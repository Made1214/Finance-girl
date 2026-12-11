# Finance Girl — Producto y UX (MVP / M1)

> Dueño: Frente 1 Producto y UX. Estado: borrador fase 0 (documentación). Fecha: 2026-12-10.
> Las decisiones transversales **D-01..D-21** del [registro de decisiones](DECISIONS.md) y las resoluciones **R-01..R-07** (antes DP-01..DP-07, §12) son vinculantes y se citan por ID.
> Documentos relacionados: [DATA-MODEL](DATA-MODEL.md) (fórmulas, EJ-xx, formato CSV), [ARCHITECTURE](ARCHITECTURE.md),
> [RELEASE](RELEASE.md) (privacidad, tiendas, respaldo del SO), [ROADMAP](ROADMAP.md) (hitos M0–M4).

## Índice

1. [Visión, problema y principios](#1-visión-problema-y-principios)
2. [Usuarios, personas y trabajos por hacer](#2-usuarios-personas-y-trabajos-por-hacer)
3. [Alcance del MVP](#3-alcance-del-mvp)
4. [Mapa de navegación](#4-mapa-de-navegación)
5. [Flujos](#5-flujos)
6. [Historias de usuario y criterios de aceptación](#6-historias-de-usuario-y-criterios-de-aceptación)
7. [Accesibilidad](#7-accesibilidad)
8. [Contenido y formato](#8-contenido-y-formato)
9. [Métricas de éxito del MVP](#9-métricas-de-éxito-del-mvp)
10. [Preguntas abiertas de producto](#10-preguntas-abiertas-de-producto)
11. [Matriz de trazabilidad](#11-matriz-de-trazabilidad)
12. [Discrepancias propuestas al coordinador](#12-discrepancias-propuestas-al-coordinador)

---

## 1. Visión, problema y principios

**Visión.** Saber en segundos cuánto dinero tengo, dónde está, en qué se va y cómo cambia mes a mes, sin entregar mis datos a nadie.

**Problema.** Las personas reparten su dinero entre efectivo, una o varias cuentas bancarias y tarjetas de crédito. La foto completa no existe en ningún sitio: la app del banco muestra solo ese banco, la tarjeta confunde deuda con gasto, y las hojas de cálculo exigen disciplina. Las apps existentes suelen pedir registro, conexión bancaria o enviar datos a terceros.

**Principios de producto** (orden de prioridad ante conflicto):

| # | Principio | Qué implica (verificable) |
|---|---|---|
| P1 | **Privado por defecto** | Sin cuenta de usuario, sin servidor, sin analítica de terceros (D-16). Ningún dato financiero sale del dispositivo salvo que la persona exporte (DAT-02). |
| P2 | **Funciona sin conexión** | Toda función del MVP opera en modo avión (CA-DAT-01-1). |
| P3 | **Cifras explicables** | Toda cifra del panel es tocable y abre la lista exacta de movimientos que la suma (D-11, PAN-05). Nunca se muestra una cifra que no se pueda reconstruir. |
| P4 | **La verdad del dato manda** | Montos exactos en unidades menores (D-01); decimales de más se rechazan, no se redondean (D-03); errores de desbordamiento visibles (D-02). |
| P5 | **Registro rápido** | Un gasto en **≤ 3 toques tras abrir el formulario** (sin contar los dígitos del monto) con cuenta, fecha y tipo predeterminados; **mediana ≤ 10 s** desde tocar "+" hasta la confirmación en prueba moderada (§9). |
| P6 | **Accesible** | WCAG 2.2 AA aplicado a móvil (D-20); cada gráfica tiene alternativa tabular. |
| P7 | **Multimoneda honesta** | Totales siempre separados por moneda; nunca se suman monedas distintas (D-15). |

## 2. Usuarios, personas y trabajos por hacer

Personas genéricas, sin país asumido. Los ejemplos usan la moneda genérica **XXX** (2 decimales) y, cuando hace falta una segunda moneda, **YYY** (0 decimales).

| Persona | Contexto | Frustración actual | Qué necesita de la app |
|---|---|---|---|
| **Ana, empleada con nómina** (28–40) | Una cuenta de nómina, una de ahorro en el mismo banco, una tarjeta de crédito y algo de efectivo. | No sabe cuánto tiene "de verdad" porque la tarjeta tiene deuda; a fin de mes no sabe en qué se le fue el dinero. | Saldo combinado con la deuda de la tarjeta restada; gastos por categoría y por comercio; pagar la tarjeta sin que cuente doble. |
| **Leo, trabajador independiente** (25–45) | Ingresos irregulares; cobra en dos monedas; usa mucho efectivo. | Mezcla monedas en una hoja de cálculo y los totales no cuadran. | Cuentas en monedas distintas, totales separados por moneda, evolución mensual de ingresos y flujo neto. |
| **Sam, estudiante o recién independizada/o** (18–25) | Una cuenta bancaria y efectivo; presupuesto ajustado; muchas compras pequeñas. | No nota cuántas veces compra café o comida para llevar. | Ranking de comercios por **frecuencia** de compra; registro en segundos desde la cola de la caja. |

**Trabajos por hacer (JTBD)**

| ID | Cuando… | quiero… | para… | Historias |
|---|---|---|---|---|
| JTBD-1 | acabo de pagar algo | anotarlo en segundos, aunque no tenga señal | no olvidarlo ni perder el control | MOV-01, DAT-01 |
| JTBD-2 | me pregunto "¿cuánto tengo?" | ver saldos por cuenta y el total por moneda, con la deuda de tarjeta restada | decidir si puedo gastar | CTA-05, PAN-01 |
| JTBD-3 | termina el mes | ver en qué categorías y comercios gasté más, por importe y por número de compras | cambiar hábitos concretos | PAN-03, PAN-04 |
| JTBD-4 | una cifra me sorprende | ver los movimientos exactos que la forman | confiar en la app y corregir errores | PAN-05, MOV-05, MOV-06 |
| JTBD-5 | comparo meses | ver ingresos, gastos y flujo neto mes a mes | saber si voy mejor o peor | PAN-02 |
| JTBD-6 | cambio de teléfono o quiero mis datos fuera | exportarlos y entender cómo recuperarlos | no perder mi historial | DAT-02, DAT-03 |

## 3. Alcance del MVP

El MVP corresponde al hito **M1** (D-19). Detalle de hitos en [ROADMAP](ROADMAP.md).

**Dentro (M1)**

- Cuentas `cash`, `bank`, `credit_card`: crear, editar, archivar/desarchivar; moneda fija; saldo inicial (en tarjeta, "deuda actual"); institución opcional para banco y tarjeta; una institución con varias cuentas (D-05, D-09, D-14, D-15).
- Movimientos `income`, `expense`, `refund`, `transfer` (incluido el pago de tarjeta): registrar, editar, eliminar con deshacer (D-04, D-05, D-06, D-12, R-01).
- Categorías predefinidas y editables; comercio opcional con normalización y autocompletado (D-13).
- Historial por período; filtros por cuenta, categoría, comercio y tipo; búsqueda por texto (D-10, D-11).
- Panel: saldos por cuenta y combinado por moneda; ingresos, gastos netos y flujo neto; evolución mensual; gráfica por categoría; ranking de comercios con alternancia importe/frecuencia; toda cifra abre los movimientos que la explican (D-07, D-11).
- Datos solo en el dispositivo (Expo SQLite), offline; exportación CSV re-importable; pantalla de privacidad con explicación de recuperación de datos; borrado total (D-16, D-17).
- Onboarding: moneda por defecto y primera cuenta.

**Fuera del MVP (hitos posteriores)**

| Funcionalidad | Hito | Nota |
|---|---|---|
| Presupuestos | M2 | |
| Metas de ahorro | M2 | |
| Movimientos recurrentes | M3 | |
| Importación CSV (propia y de bancos) | M3 | El CSV de M1 ya se diseña re-importable (D-17). |
| Respaldo completo exportar/restaurar | M3 | En M1 solo CSV + respaldo del SO "mejor esfuerzo". |
| Sincronización en la nube / cuenta de usuario | M4 | Opcional, Supabase (D-17, D-18). |
| Integración bancaria | M4 | Sujeta a país, proveedor y consentimiento. |
| Conversión de moneda y transferencias entre monedas | Posterior (ver [ROADMAP](ROADMAP.md)) | D-04, D-15. |
| Dividir un movimiento en varias categorías, adjuntar fotos/recibos, etiquetas, widgets, bloqueo biométrico | Sin hito asignado | Candidatos; ver §10. |

## 4. Mapa de navegación

Barra de pestañas inferior con 4 pestañas y un botón central **"+"** (no es pestaña: abre el modal de registro).

```mermaid
flowchart TD
  subgraph ONB[Onboarding - solo primera vez]
    O1[O1 Bienvenida y privacidad] --> O2[O2 Moneda por defecto] --> O3[O3 Primera cuenta]
  end
  O3 --> P

  subgraph TABS[Pestañas]
    P[Panel]
    M[Movimientos]
    PLUS((+ Nuevo))
    C[Cuentas]
    A[Ajustes]
  end

  P --> P1[Detalle: Evolución mensual]
  P --> P2[Detalle: Gastos por categoría]
  P --> P3[Detalle: Ranking de comercios]
  P -- tocar cifra --> M
  P1 -- tocar mes --> M
  P2 -- tocar categoría --> M
  P3 -- tocar comercio --> M

  M --> MF[[Modal: Filtros]]
  M --> MD[Detalle de movimiento]
  MD --> ME[[Modal: Editar movimiento]]
  MD --> MR[[Modal: Registrar reembolso]]
  MD --> MX{{Eliminar + Deshacer<br/>confirmación solo si tiene reembolsos}}

  PLUS --> NM[[Modal: Nuevo movimiento<br/>Gasto / Ingreso / Transferencia / Reembolso]]

  C --> CD[Detalle de cuenta]
  C --> CN[[Modal: Nueva cuenta]]
  C --> CA[Sección Archivadas]
  CD --> CE[[Modal: Editar cuenta]]
  CD --> CP[[Modal: Pagar tarjeta = transferencia]]
  CD --> CX{{Confirmar archivar}}
  CD -- ver movimientos --> M

  A --> A1[Categorías]
  A --> A2[Comercios]
  A --> A3[Instituciones]
  A --> A4[Moneda por defecto]
  A --> A5[Exportar CSV]
  A --> A6[Privacidad y datos]
  A6 --> A7{{Borrar todos los datos}}
  A --> A8[Acerca de]
```

**Pantallas y contenido mínimo**

| Pantalla | Contenido |
|---|---|
| Panel | Selector de período (mes por defecto / año / rango); selector de moneda si hay > 1; tarjetas Ingresos, Gastos (neto, con desglose), Flujo neto, Saldo combinado; bloque Gastos por categoría (top 6 + "Otras"); bloque Ranking de comercios (top 5, alternancia Importe/Frecuencia); mini evolución mensual. |
| Movimientos | Selector de período, buscador, chips de filtros activos, encabezado de totales por moneda, lista agrupada por día. |
| Nuevo/Editar movimiento | Selector de tipo (segmentado); monto con teclado numérico; cuenta (o origen/destino); categoría (fila de frecuentes + "Todas"); comercio con autocompletado; fecha (hoy por defecto); nota opcional (≤ 200 caracteres). |
| Cuentas | Saldo combinado por moneda; cuentas agrupadas por moneda y por institución; sección "Archivadas" plegada. |
| Detalle de cuenta | Saldo actual, variación del período (incluye transferencias), saldo inicial y fecha de apertura, movimientos; acciones: Editar, Archivar/Desarchivar, Pagar tarjeta (solo tarjetas), Eliminar (solo sin movimientos). |
| Ajustes | Categorías, Comercios, Instituciones, Moneda por defecto, Exportar CSV, Privacidad y datos, Acerca de. |

Modales auxiliares: selector de período, selector de cuenta, selector de categoría, selector de moneda (buscable por código y nombre), diálogos de confirmación (solo gasto con reembolsos enlazados, archivar y borrado total), aviso con "Deshacer".

## 5. Flujos

Convenciones: "hoy" = 2026-12-10; período por defecto = mes calendario en curso (D-10). Los montos de ejemplo se escriben `1.000,00` solo a efectos ilustrativos; la app formatea según la configuración regional del dispositivo (§8).

### 5.1 Flujos de registro

**F-01 Onboarding (DAT-04, DAT-05).** O1 Bienvenida: qué hace la app, con dos opciones: "Empezar" y "Ya tengo cuenta". La segunda inicia sesión, restaura los datos (DAT-06) y lleva al panel sin pasar por O2–O3. Con "Empezar" → O2 Moneda por defecto: preseleccionada según la región del dispositivo si hay correspondencia; buscable; obligatoria → O3 Primera cuenta: tipo (Efectivo por defecto), nombre (sugerido: "Efectivo"), saldo inicial (o deuda actual si es tarjeta), institución si aplica → Panel con estado vacío y llamada a registrar el primer movimiento. No hay creación parcial: si se interrumpe antes de O3, nada se guarda.

**F-02 Registrar gasto (MOV-01).** "+" → tipo Gasto preseleccionado; foco en monto; cuenta = última usada (activa); fecha = hoy. Escribir monto → tocar categoría frecuente (1) → Guardar (2). Opcional: comercio (autocompleta), fecha, nota, cambiar cuenta. Si la fecha es posterior a hoy, se etiqueta "Fecha futura" (R-05); si es anterior a la apertura de la cuenta, se muestra el aviso V-18 y se permite guardar (R-06). Tras guardar: aviso "Gasto guardado" y vuelta a la pantalla anterior con cifras recalculadas.

**F-03 Registrar ingreso (MOV-02).** Igual que F-02 con tipo Ingreso; categoría opcional (lista de ingresos).

**F-04 Registrar transferencia (MOV-03).** Tipo Transferencia → origen (última cuenta usada) → destino (solo cuentas activas de la misma moneda, sin el origen) → monto → Guardar. Una sola entrada en el historial "Origen → Destino".

**F-05 Pago de tarjeta (MOV-03).** Detalle de tarjeta → "Pagar tarjeta" → transferencia prellenada: destino = la tarjeta, monto = deuda actual (editable), origen = última cuenta no-tarjeta usada de la misma moneda → Guardar. Texto de ayuda: "Pagar la tarjeta no es un gasto: tus compras ya se contaron cuando las hiciste".

**F-06 Reembolso (MOV-04).** Camino A (enlazado): Detalle de un gasto → "Registrar reembolso" → cuenta (solo de la moneda del gasto, R-03), categoría y comercio heredados (editables; la categoría no se puede vaciar, R-02), máximo pendiente visible → monto → fecha (hoy) → Guardar. Camino B (sin enlace): "+" → Reembolso → cuenta, categoría de gasto obligatoria (R-02), comercio opcional, monto. Mensaje: "Un reembolso reduce tus gastos del período en que lo recibes; no es un ingreso".

**F-07 Editar movimiento (MOV-05).** Movimientos → detalle → Editar → mismos campos y validaciones que al crear → Guardar recalcula todo; "Cancelar" con cambios pide "¿Descartar cambios?".

**F-08 Borrar con deshacer (MOV-06, R-01).** Detalle → Eliminar → el movimiento se elimina al instante, sin diálogo → aviso "Gasto eliminado · Deshacer" (~5 s). Excepción: si es un gasto con reembolsos enlazados, antes se muestra un diálogo de confirmación (TX-06) y, al confirmar, los reembolsos quedan desenlazados (D-12).

**F-09 Archivar cuenta (CTA-03).** Detalle de cuenta → Archivar → diálogo (con advertencia si saldo ≠ 0) → la cuenta pasa a "Archivadas". Desarchivar desde la misma pantalla.

### 5.2 Flujos de consulta

**F-10 Panel → profundizar (PAN-01, PAN-05).** Panel → tocar cualquier cifra → Movimientos con el filtro exacto en chips (p. ej. "Diciembre 2026 · Gastos y reembolsos") y encabezado cuyo total iguala la cifra → atrás vuelve al panel en el mismo período.

**F-11 Historial filtrado (BUS-01..03).** Movimientos → período → "Filtros" (cuentas, categorías, comercios, tipos; selección múltiple) → aplicar → chips → buscar texto → detalle.

**F-12 Ranking de comercios (PAN-04).** Panel → bloque Comercios → alternar Importe/Frecuencia → "Ver todos" → tocar comercio → Movimientos filtrados por comercio y período.

**F-13 Evolución mensual (PAN-02).** Panel → mini gráfica → detalle: barras de ingresos y gastos netos por mes, flujo neto y saldo al cierre, "Ver como tabla", variación vs mes anterior → tocar un mes → Movimientos de ese mes.

**F-14 Exportar CSV (DAT-02).** Ajustes → Exportar CSV → explicación (qué contiene, que es para respaldo/traslado) → "Exportar" → hoja de compartir del sistema → mensaje de cuidado del archivo.

### 5.3 Estados vacíos

| Lugar | Condición | Texto | Acción |
|---|---|---|---|
| Panel | Sin movimientos en el período | "Aún no hay movimientos en {mes}." | "Registrar movimiento" |
| Movimientos | Sin resultados en el período | "No hay movimientos en {período}." | "Registrar movimiento" |
| Movimientos | Sin resultados por filtro/búsqueda | "Ningún movimiento coincide con estos filtros." | "Limpiar filtros" |
| Gastos por categoría / Comercios | Sin gastos | "Sin gastos en {período}." | — |
| Comercios | Gastos pero ninguno con comercio | "Añade el comercio al registrar un gasto para ver aquí dónde compras más." | — |
| Cuentas → Archivadas | Ninguna | (sección oculta) | — |
| Exportar | Sin datos | "No hay datos para exportar." | Botón deshabilitado |

### 5.4 Validaciones y errores

| ID | Condición | Comportamiento | Mensaje |
|---|---|---|---|
| V-01 | Más decimales que el exponente de la moneda (D-03), p. ej. `12,345` en XXX o `5,5` en YYY | Se rechaza: error en el campo, Guardar deshabilitado, no se redondea | "XXX admite como máximo 2 decimales." / "YYY no admite decimales." |
| V-02 | Monto vacío o 0 | Rechazo | "Escribe un monto mayor que 0." |
| V-03 | Monto > 999_999_999_999 unidades menores (D-02) | Rechazo | "El monto máximo es {máximo formateado}." |
| V-04 | Saldo inicial con \|x\| > 999_999_999_999 unidades menores | Rechazo | Igual que V-03 |
| V-05 | Gasto o reembolso (enlazado o no) sin categoría de gasto (D-13, R-02) | Rechazo | "Elige una categoría." |
| V-06 | Transferencia con origen = destino (D-04) | Destino excluye el origen; si se fuerza al editar, rechazo | "El origen y el destino deben ser cuentas distintas." |
| V-07 | Transferencia entre monedas distintas (D-04) | El selector de destino solo ofrece cuentas de la misma moneda; explicación visible | "Solo puedes transferir entre cuentas de la misma moneda ({moneda}). Las transferencias entre monedas llegarán en una versión posterior." |
| V-08 | Reembolso enlazado > gasto original − reembolsos previos (D-06) | Rechazo | "Este gasto tiene {pendiente} pendientes de reembolsar." |
| V-09 | Reembolso enlazado a cuenta de otra moneda (R-03) | El selector solo ofrece cuentas de la moneda del gasto original | "El reembolso debe entrar en una cuenta en {moneda del gasto}." |
| V-10 | Editar gasto a un monto < reembolsos enlazados | Rechazo | "El monto no puede ser menor que lo ya reembolsado ({total})." |
| V-11 | Nombre de cuenta vacío | Rechazo | "Escribe un nombre para la cuenta." |
| V-12 | Nombre de cuenta activa duplicado (normalizado) | Rechazo | "Ya tienes una cuenta con ese nombre." |
| V-13 | Categoría duplicada en la misma lista (normalizada) | Rechazo | "Ya existe la categoría {nombre}." |
| V-14 | Cambiar moneda de cuenta con movimientos (D-15) | Campo deshabilitado | "La moneda no se puede cambiar porque la cuenta tiene movimientos." |
| V-15 | Suma que excede 2^53−1 (`AmountOverflow`, D-02) | La cifra no se muestra; se muestra error explícito | "No se pudo calcular esta cifra porque supera el límite admitido." |
| V-16 | Texto pegado ambiguo en monto (p. ej. `1.234` cuando el separador decimal es coma y la moneda tiene 0 decimales) | Se interpreta según la configuración regional; si no es válido, rechazo | "Revisa el formato del monto." |
| V-17 | Fallo de escritura en la base de datos | No se cierra el formulario; los datos introducidos se conservan | "No se pudo guardar. Inténtalo de nuevo." |
| V-18 | Fecha del movimiento anterior a la `opening_date` de su cuenta (R-06) | Aviso no bloqueante; se permite guardar | TX-15 |

## 6. Historias de usuario y criterios de aceptación

### 6.0 Convenciones y datos de prueba

- Prioridad MoSCoW: **M** Must, **S** Should, **C** Could, **W** Won't (en M1).
- Moneda **XXX** exponente 2; **YYY** exponente 0. Cifras entre paréntesis = unidades menores (D-01).
- "Hoy" = 2026-12-10 (reloj inyectado en pruebas). Período = diciembre 2026 salvo indicación.
- Las pruebas E2E fijan la configuración regional del dispositivo de prueba; los criterios se verifican por unidades menores o por el texto que produce `Intl` con esa configuración.
- Las fórmulas son las de D-07 y [DATA-MODEL](DATA-MODEL.md); este documento no las redefine. Saldo actual = saldo a hoy (R-05); el saldo inicial aplica desde `opening_date` inclusive (R-06).

**Conjuntos de datos (fixtures)**

| ID | Contenido |
|---|---|
| **F-EJ01** | Caso EJ-01 (D-08). Cuentas `bank` XXX con institución "Banco A", apertura 2026-12-01: Principal 1.000,00 (100000), Ahorros 0,00. Movimientos: 2026-12-02 ingreso 500,00 en Principal, categoría Salario; 2026-12-03 gasto 120,00 en Principal, categoría Comida, comercio "Café Luna"; 2026-12-04 transferencia 200,00 Principal → Ahorros. |
| **F-TC** | F-EJ01 + cuenta `credit_card` "Tarjeta A" (XXX, Banco A, deuda actual 300,00 → saldo −30000). |
| **F-MM** | F-EJ01 + cuenta `cash` "Cuenta Y" en YYY con saldo inicial 5.000 (5000). |
| **F-EVO** | Igual que F-EJ01 pero con apertura 2026-10-01 en ambas cuentas y además: 2026-10-15 ingreso 800,00 en Principal; 2026-10-20 gasto 300,00 en Principal (Vivienda). Noviembre sin movimientos. |
| **F-CAT** | Cuenta Principal XXX; diciembre: gastos Vivienda 400,00, Transporte 200,00, Ocio 100,00. |
| **F-COM** | Cuenta Principal XXX; diciembre: "Super Norte" 1 gasto de 200,00; "Café Luna" 3 gastos de 10,00; "Farmacia Sol" 2 gastos (10,00 y 15,00); 2 gastos sin comercio por 40,00 en total. |

---

### Épica CTA — Cuentas e instituciones

#### CTA-01 Crear cuenta — **M**
Como persona que reparte su dinero en varios sitios, quiero crear cuentas de efectivo, banco y tarjeta de crédito con su moneda, saldo inicial e institución, para que la app refleje dónde está mi dinero.

- **CA-CTA-01-1** — Dado que no hay cuentas bancarias, cuando creo una cuenta Banco "Principal", moneda XXX, institución nueva "Banco A", saldo inicial 1.000,00 y apertura 2026-12-01, entonces aparece en Cuentas bajo "Banco A" con saldo XXX 1.000,00 (100000) y los Ingresos del panel de diciembre siguen en XXX 0,00 (el saldo inicial no es ingreso, D-10).
- **CA-CTA-01-2** — Dado el formulario con tipo Tarjeta de crédito, cuando escribo nombre "Tarjeta A" y deuda actual 300,00 y guardo, entonces la cuenta muestra "Deuda XXX 300,00", su saldo almacenado es −30000 y el saldo combinado XXX baja 300,00 (D-05).
- **CA-CTA-01-3** — Dado el tipo Efectivo, cuando abro el formulario, entonces no se muestra el campo Institución; dado el tipo Banco o Tarjeta, el campo se muestra, es opcional y guardar sin institución crea la cuenta sin agrupación de institución (D-14).
- **CA-CTA-01-4** — Dado "Principal" asociada a "Banco A", cuando creo "Ahorros" (Banco, XXX, 0,00) eligiendo "Banco A", entonces el grupo "Banco A" en Cuentas contiene exactamente 2 cuentas: Principal y Ahorros.
- **CA-CTA-01-5** — Dado moneda XXX, cuando escribo saldo inicial `10,005`, entonces se muestra V-01 "XXX admite como máximo 2 decimales", Guardar queda deshabilitado y no se crea la cuenta; dado moneda YYY y `10,5`, se muestra "YYY no admite decimales" (D-03).
- **CA-CTA-01-6** — Dado moneda XXX, cuando escribo saldo inicial 10.000.000.000,00 (1000000000000), entonces se muestra V-03 y no se guarda; con 9.999.999.999,99 (999999999999) se guarda (D-02).
- **CA-CTA-01-7** — Dado una cuenta activa "Principal", cuando intento crear otra con nombre " principal " o con nombre vacío, entonces se muestra V-12 o V-11 respectivamente y no se crea ninguna cuenta.
- **CA-CTA-01-8** — Dado "Tarjeta A" con deuda 300,00, cuando indico límite de crédito 2.000,00, entonces el detalle muestra "Disponible XXX 1.700,00" como dato informativo y ingresos, gastos, flujo neto y saldo combinado no cambian (D-05).

#### CTA-02 Editar cuenta — **M**
Como usuaria, quiero corregir el nombre, la institución o el saldo inicial de una cuenta, para que los saldos sean correctos sin rehacer mis movimientos.

- **CA-CTA-02-1** — Dado F-EJ01, cuando renombro "Principal" a "Cuenta nómina", entonces los 3 movimientos de esa cuenta muestran "Cuenta nómina" en historial y filtros, y el CSV exportado conserva el mismo `account_id` que antes.
- **CA-CTA-02-2** — Dado F-EJ01, cuando cambio el saldo inicial de Principal de 1.000,00 a 900,00, entonces Principal pasa a 1.080,00 (108000), el combinado a 1.280,00 y los Ingresos, Gastos y Flujo neto siguen en 500,00 / 120,00 / 380,00.
- **CA-CTA-02-3** — Dado que Principal tiene movimientos, cuando abro Editar, entonces el campo moneda está deshabilitado con el texto V-14; dado una cuenta sin movimientos en XXX con saldo inicial 10,50, cuando cambio la moneda a YYY, entonces el saldo inicial se revalida y muestra "YYY no admite decimales" hasta corregirlo.
- **CA-CTA-02-4** — Dado una cuenta sin movimientos, cuando abro su detalle, entonces existe la acción "Eliminar cuenta" y tras confirmar desaparece de todas las listas; dado Principal (con movimientos), la acción "Eliminar" no existe y solo se ofrece "Archivar" (D-09).
- **CA-CTA-02-5** — Dado Ahorros en "Banco A", cuando cambio su institución a "Banco B", entonces Cuentas muestra Ahorros bajo "Banco B" y "Banco A" queda con 1 cuenta; los saldos no cambian.
- **CA-CTA-02-6** — Dado una cuenta con movimientos, cuando abro Editar, entonces el tipo de cuenta (efectivo/banco/tarjeta) no es editable (evita cambiar el signo del saldo de una tarjeta con historial).

#### CTA-03 Archivar / desarchivar cuenta — **M**
Como usuaria, quiero archivar cuentas que ya no uso, para que no estorben al registrar sin perder su historial.

- **CA-CTA-03-1** — Dado F-EJ01, cuando elijo Archivar en Ahorros (saldo 200,00), entonces se muestra la advertencia TX-07 con el importe "XXX 200,00"; al confirmar, Ahorros desaparece de la lista activa y aparece en "Archivadas".
- **CA-CTA-03-2** — Dado Ahorros archivada, cuando abro Nuevo movimiento (cualquier tipo), entonces ningún selector de cuenta, origen o destino ofrece Ahorros.
- **CA-CTA-03-3** — Dado Ahorros archivada, cuando abro el panel de diciembre, entonces el combinado sigue en XXX 1.380,00 con la nota TX-16 "Incluye XXX 200,00 en cuentas archivadas" (R-07); el historial sigue mostrando "Principal → Ahorros 200,00"; el filtro de cuentas ofrece "Ahorros (archivada)"; y el CSV exportado incluye la cuenta y el movimiento (D-09).
- **CA-CTA-03-4** — Dado una cuenta con saldo 0,00, cuando la archivo, entonces el diálogo de confirmación no muestra advertencia de saldo.
- **CA-CTA-03-5** — Dado Ahorros archivada, cuando elijo Desarchivar, entonces vuelve a la lista activa y a los selectores, con 1 movimiento y saldo 200,00 sin cambios.
- **CA-CTA-03-6** — Dado Ahorros archivada, cuando edito la transferencia Principal → Ahorros y cambio el monto a 150,00, entonces el formulario conserva Ahorros como destino (marcada "archivada"), se guarda y Ahorros queda en 150,00.

#### CTA-04 Gestionar instituciones — **S**
Como usuaria con varias cuentas en un mismo banco, quiero gestionar instituciones, para ver mis cuentas agrupadas por entidad.

- **CA-CTA-04-1** — Dado el formulario de cuenta Banco, cuando escribo una institución inexistente "Banco B" y guardo, entonces se crea y Ajustes → Instituciones lista "Banco A (2 cuentas)" y "Banco B (1 cuenta)".
- **CA-CTA-04-2** — Dado "Banco A" existente, cuando escribo " banco  a" en el campo institución, entonces se sugiere "Banco A" y al guardar no se crea una institución nueva (la lista sigue con el mismo número de elementos).
- **CA-CTA-04-3** — Dado "Banco A" con Principal y Ahorros, cuando la renombro a "Banco Uno", entonces Cuentas agrupa ambas bajo "Banco Uno".
- **CA-CTA-04-4** — Dado "Banco A" con 2 cuentas, cuando intento eliminarla, entonces se bloquea con "Quita esta institución de sus 2 cuentas para poder eliminarla"; dado "Banco B" sin cuentas, se elimina tras confirmar.

#### CTA-05 Ver saldos por cuenta y combinado por moneda — **M**
Como usuaria, quiero ver el saldo de cada cuenta y el total por moneda, para saber cuánto dinero tengo realmente.

- **CA-CTA-05-1** — Dado F-EJ01, cuando abro Cuentas, entonces veo Principal XXX 1.180,00 (118000), Ahorros XXX 200,00 (20000) y combinado XXX 1.380,00 (138000) (EJ-01, D-08).
- **CA-CTA-05-2** — Dado F-TC, cuando abro Cuentas, entonces Tarjeta A muestra deuda XXX 300,00 y el combinado XXX es 1.080,00 (108000) (D-05, D-07).
- **CA-CTA-05-3** — Dado F-MM, cuando abro Cuentas o el panel, entonces hay dos totales separados, XXX 1.380,00 y YYY 5.000, y en ninguna pantalla aparece una suma que mezcle XXX y YYY (D-15).
- **CA-CTA-05-4** — Dado F-EJ01, cuando abro el detalle de Principal, entonces veo la fila "Saldo inicial 1.000,00 (2026-12-01)" y los efectos +500,00, −120,00, −200,00, cuya suma con el saldo inicial es 1.180,00.
- **CA-CTA-05-5** — Dado F-EJ01, cuando abro el detalle de Principal en diciembre, entonces se muestra "Variación del período +180,00 (incluye transferencias)", distinta del flujo neto del panel (380,00) (D-07).
- **CA-CTA-05-6** — Dado F-EJ01 más un gasto de 50,00 en Principal con fecha 2026-12-20 (futura), cuando abro Cuentas el 2026-12-10, entonces Principal muestra 1.180,00 y el gasto aparece en el historial con la etiqueta "Fecha futura"; con el reloj en 2026-12-20, Principal muestra 1.130,00 y la etiqueta desaparece (R-05).
- **CA-CTA-05-7** — Dado F-EJ01 (apertura 2026-12-01), cuando se calcula el saldo de Principal al 2026-11-30 y al 2026-12-01, entonces es 0,00 y 1.000,00 respectivamente (el saldo inicial aplica desde `opening_date` inclusive, R-06).
- **CA-CTA-05-8** — Dado F-EJ01 con Ahorros archivada (200,00), cuando abro Cuentas, entonces bajo el combinado XXX 1.380,00 aparece TX-16 "Incluye XXX 200,00 en cuentas archivadas"; dado Ahorros archivada con saldo 0,00, la nota no aparece (R-07).

---

### Épica MOV — Movimientos

#### MOV-01 Registrar gasto — **M**
Como usuaria que acaba de pagar algo, quiero registrar el gasto con su categoría y, si lo sé, el comercio, para saber en qué se va mi dinero.

- **CA-MOV-01-1** — Dado F-EJ01, con Principal como última cuenta usada, cuando toco "+", escribo `45` en el teclado numérico, toco la categoría "Transporte" en la fila de frecuentes (toque 1) y toco Guardar (toque 2), entonces se crea un gasto de XXX 45,00 con fecha 2026-12-10 en Principal, Principal pasa a 1.135,00 y se usaron ≤ 3 toques tras abrir el formulario sin contar dígitos (P5).
- **CA-MOV-01-2** — Dado un gasto de 45,00 sin categoría, cuando toco Guardar, entonces se muestra V-05 "Elige una categoría" y no se crea ningún movimiento (D-13).
- **CA-MOV-01-3** — Dado el formulario, cuando el monto está vacío o es `0`, entonces Guardar muestra V-02 y no se crea movimiento.
- **CA-MOV-01-4** — Dado la cuenta Principal (XXX), cuando escribo `12,345`, entonces se muestra V-01 y no se guarda; dado "Cuenta Y" (YYY), cuando escribo `5,5`, entonces se muestra "YYY no admite decimales" y no se guarda; en ningún caso se guarda un valor redondeado (D-03).
- **CA-MOV-01-5** — Dado la cuenta Principal, cuando escribo 10.000.000.000,00, entonces se muestra V-03 y no se guarda; 9.999.999.999,99 (999999999999) se guarda (D-02).
- **CA-MOV-01-6** — Dado el comercio existente "Café Luna", cuando escribo " cafe   LUNA " en el campo comercio, entonces se sugiere "Café Luna"; al guardar, el gasto queda asociado a ese comercio y Ajustes → Comercios sigue mostrando un único "Café Luna" (D-13).
- **CA-MOV-01-7** — Dado que no existe "Panadería Sol", cuando lo escribo y guardo el gasto, entonces se crea el comercio y en el siguiente gasto escribir "pan" lo sugiere.
- **CA-MOV-01-8** — Dado F-TC, cuando registro un gasto de 250,00 en Tarjeta A (Comida, 2026-12-06), entonces Tarjeta A muestra deuda 550,00 (−55000), los Gastos de diciembre son 370,00 y Principal sigue en 1.180,00 (D-05).
- **CA-MOV-01-9** — Dado el formulario, cuando cambio la fecha a 2026-11-28 y guardo un gasto de 30,00 (tras el aviso V-18 de CA-MOV-01-10), entonces aparece en el historial y panel de noviembre 2026 y no en diciembre (D-10).
- **CA-MOV-01-10** — Dado Principal con apertura 2026-12-01 y saldo inicial 1.000,00 (F-EJ01), cuando registro un gasto de 30,00 con fecha 2026-11-28, entonces se muestra el aviso TX-15 "Esta fecha es anterior a la apertura de Principal (1 dic 2026)…" sin bloquear, se guarda, el saldo de Principal al 2026-11-30 es −30,00 y el saldo actual es 1.150,00 (R-06).

#### MOV-02 Registrar ingreso — **M**
Como persona que cobra, quiero registrar mis ingresos, para conocer mi flujo neto del mes.

- **CA-MOV-02-1** — Dado Principal 1.000,00 sin movimientos, cuando registro un ingreso de 500,00 en Principal con categoría Salario el 2026-12-02, entonces Principal pasa a 1.500,00 y el panel de diciembre muestra Ingresos 500,00, Gastos 0,00, Flujo neto 500,00.
- **CA-MOV-02-2** — Dado el formulario de ingreso, cuando guardo 100,00 sin categoría, entonces se crea, el historial lo muestra como "Sin categoría" y el filtro de categorías ofrece "Sin categoría" (D-13).
- **CA-MOV-02-3** — Dado el formulario de ingreso, cuando abro el selector de categoría, entonces solo aparecen categorías de ingreso (p. ej. Salario) y no de gasto (p. ej. Comida).
- **CA-MOV-02-4** — Dado el formulario de ingreso, cuando escribo `0`, `12,345` (XXX) o 10.000.000.000,00, entonces se rechaza con V-02, V-01 y V-03 respectivamente.

#### MOV-03 Registrar transferencia (incluido pago de tarjeta) — **M**
Como usuaria, quiero mover dinero entre mis cuentas o pagar mi tarjeta, para que los saldos cuadren sin inflar mis ingresos ni mis gastos.

- **CA-MOV-03-1** — Dado Principal 1.000,00 y Ahorros 0,00 con el ingreso de 500,00 y el gasto de 120,00 de EJ-01, cuando registro una transferencia de 200,00 Principal → Ahorros, entonces Principal = 1.180,00 (118000), Ahorros = 200,00 (20000), combinado = 1.380,00 (138000), y el panel sigue en Ingresos 500,00, Gastos 120,00, Flujo neto 380,00 (38000): la transferencia queda excluida (D-07, D-08).
- **CA-MOV-03-2** — Dado F-EJ01, cuando veo el historial sin filtro de cuenta, entonces la transferencia aparece una sola vez como "Principal → Ahorros XXX 200,00"; con filtro Principal aparece como −200,00 y con filtro Ahorros como +200,00 (D-04).
- **CA-MOV-03-3** — Dado origen Principal, cuando abro el selector de destino, entonces Principal no aparece; dado una transferencia existente Principal → Ahorros, cuando cambio el origen a Ahorros, entonces se muestra V-06 y Guardar queda deshabilitado.
- **CA-MOV-03-4** — Dado F-MM y origen Principal (XXX), cuando abro el selector de destino, entonces "Cuenta Y" (YYY) no aparece y se muestra el texto V-07 (D-04, D-15).
- **CA-MOV-03-5** — Dado F-TC más un gasto de 250,00 en Tarjeta A (deuda 550,00, combinado 830,00), cuando toco "Pagar tarjeta" en Tarjeta A, entonces se abre una transferencia con destino Tarjeta A y monto 550,00 editable; al guardar con origen Principal: Tarjeta A = 0,00, Principal = 630,00, combinado sigue en 830,00, Gastos de diciembre = 370,00 (no 920,00) y Flujo neto = 130,00 antes y después del pago (D-05).
- **CA-MOV-03-6** — Dado Tarjeta A con deuda 100,00, cuando registro un pago de 150,00, entonces se acepta y Tarjeta A muestra "Saldo a favor XXX 50,00" (+5000).

#### MOV-04 Registrar reembolso — **M**
Como usuaria que devolvió una compra, quiero registrar el reembolso, enlazado o no al gasto original, para que mis gastos reflejen lo que realmente pagué.

- **CA-MOV-04-1** — Dado el gasto de 120,00 de F-EJ01 (Comida, "Café Luna", Principal), cuando toco "Registrar reembolso" en su detalle, entonces el formulario muestra tipo Reembolso enlazado, cuenta Principal, categoría Comida y comercio "Café Luna" prellenados y editables, y el texto "Hasta XXX 120,00".
- **CA-MOV-04-2** — Dado F-EJ01, cuando registro un reembolso enlazado de 20,00 con fecha 2026-12-08, entonces Principal = 1.200,00, y el panel de diciembre muestra Ingresos 500,00 (sin cambio), Gastos 100,00 con desglose "Brutos 120,00 · Reembolsos 20,00", Flujo neto 400,00 y Comida 100,00 en la gráfica por categoría (D-06, D-07).
- **CA-MOV-04-3** — Dado F-EJ01, cuando registro un reembolso enlazado de 20,00 con fecha 2027-01-05, entonces diciembre sigue en Gastos 120,00 y Flujo neto 380,00, y enero 2027 muestra Ingresos 0,00, Gastos −20,00 con desglose "Brutos 0,00 · Reembolsos 20,00", la nota TX-10 y Flujo neto 20,00 (D-06).
- **CA-MOV-04-4** — Dado el gasto de 120,00 con un reembolso enlazado previo de 20,00, cuando registro otro reembolso enlazado de 100,01, entonces se muestra V-08 "Este gasto tiene XXX 100,00 pendientes de reembolsar" y no se guarda; con 100,00 se guarda y el detalle del gasto muestra "Totalmente reembolsado" sin permitir más reembolsos enlazados.
- **CA-MOV-04-5** — Dado F-EJ01, cuando registro desde "+" un reembolso sin enlace de 30,00 en Principal, categoría Comida, el 2026-12-09, entonces se guarda y los Gastos de diciembre son 90,00 (Comida 90,00); si no elijo categoría, se muestra V-05 y no se guarda (R-02).
- **CA-MOV-04-6** — Dado F-MM, cuando registro un reembolso enlazado al gasto en XXX, entonces el selector de cuenta no ofrece "Cuenta Y" (YYY) (V-09, R-03).
- **CA-MOV-04-7** — Dado el reembolso enlazado de 20,00 de CA-MOV-04-2, cuando abro el ranking de comercios de diciembre, entonces "Café Luna" muestra importe 100,00 en modo Importe y 1 compra en modo Frecuencia (el reembolso no resta conteo, D-06).
- **CA-MOV-04-8** — Dado el formulario de reembolso enlazado al gasto de 120,00 (categoría Comida heredada), cuando intento dejar la categoría vacía, entonces se muestra V-05 y Guardar queda deshabilitado; el selector solo ofrece categorías de gasto (R-02).

#### MOV-05 Editar movimiento — **M**
Como usuaria que se equivocó, quiero editar cualquier dato de un movimiento, para que todas las cifras se corrijan solas.

- **CA-MOV-05-1** — Dado F-EJ01, cuando cambio el gasto de 120,00 a 150,00 y guardo, entonces, sin reiniciar la app, Principal = 1.150,00, combinado = 1.350,00, Gastos = 150,00 y Flujo neto = 350,00 (D-12).
- **CA-MOV-05-2** — Dado F-EJ01 y una cuenta Efectivo XXX 0,00, cuando cambio la cuenta del gasto de 120,00 a Efectivo, entonces Principal = 1.300,00, Efectivo = −120,00 y Gastos sigue en 120,00.
- **CA-MOV-05-3** — Dado F-EJ01, cuando cambio la fecha del gasto de 2026-12-03 a 2026-11-30 y acepto el aviso V-18 (anterior a la apertura, R-06), entonces diciembre muestra Gastos 0,00 y Flujo neto 500,00, noviembre muestra Gastos 120,00 y Principal sigue en 1.180,00.
- **CA-MOV-05-4** — Dado F-EJ01, cuando cambio la transferencia de 200,00 a 250,00, entonces Principal = 1.130,00, Ahorros = 250,00 e Ingresos/Gastos/Flujo neto siguen en 500,00/120,00/380,00.
- **CA-MOV-05-5** — Dado el gasto de 120,00 con un reembolso enlazado de 20,00, cuando cambio su monto a 10,00, entonces se muestra V-10 "…(XXX 20,00)" y no se guarda; con 20,00 se guarda.
- **CA-MOV-05-6** — Dado el gasto de 120,00 de F-EJ01, cuando cambio su tipo a Ingreso, entonces la categoría se vacía y al guardar sin categoría: Ingresos = 620,00, Gastos = 0,00, Flujo neto = 620,00, Principal = 1.420,00; dado una transferencia o un reembolso, el selector de tipo está deshabilitado.
- **CA-MOV-05-7** — Dado un formulario de edición con cambios sin guardar, cuando toco Cancelar o atrás, entonces se pregunta "¿Descartar cambios?" y, si confirmo, el movimiento queda idéntico al original.

#### MOV-06 Eliminar movimiento con deshacer — **M**
Como usuaria, quiero eliminar un movimiento y poder deshacerlo al instante, para corregir errores sin miedo.

- **CA-MOV-06-1** — Dado F-EJ01, cuando toco Eliminar en el gasto de 120,00 (sin reembolsos enlazados), entonces no se muestra ningún diálogo, el gasto desaparece del historial, Principal = 1.300,00, Gastos = 0,00, Flujo neto = 500,00 y aparece el aviso TX-05 "Gasto eliminado · Deshacer" (D-12, R-01).
- **CA-MOV-06-2** — Dado el aviso de CA-MOV-06-1 visible, cuando toco Deshacer, entonces el gasto vuelve con el mismo id, fecha, categoría, comercio y `created_at`, en la misma posición del historial, y Principal = 1.180,00.
- **CA-MOV-06-3** — Dado el aviso de deshacer, entonces permanece visible ~5 s (entre 5 y 6 s); con TalkBack/VoiceOver activo permanece hasta que la persona lo descarta o sale de la pantalla; una vez cerrado, el movimiento no reaparece al reabrir la app (borrado definitivo).
- **CA-MOV-06-4** — Dado F-EJ01, cuando elimino la transferencia de 200,00 (sin diálogo, R-01), entonces Principal = 1.380,00 y Ahorros = 0,00; un solo Deshacer restaura ambos saldos (1.180,00 y 200,00).
- **CA-MOV-06-5** — Dado el gasto de 120,00 con un reembolso enlazado de 20,00 (2026-12-08), cuando elijo eliminar el gasto, entonces, por excepción a R-01, se muestra un diálogo de confirmación (TX-06) que indica "Tiene 1 reembolso enlazado (XXX 20,00). El reembolso se conservará, sin enlace."; tras confirmar, el reembolso sigue con categoría Comida y comercio "Café Luna" sin enlace, y Gastos de diciembre = −20,00 con la nota TX-10; Deshacer restaura el gasto y vuelve a enlazar el reembolso.
- **CA-MOV-06-6** — Dado el diálogo de confirmación de CA-MOV-06-5, cuando toco Cancelar, entonces no cambia ningún dato (el gasto y el enlace del reembolso siguen intactos).
- **CA-MOV-06-7** — Dado F-EJ01, cuando elimino el ingreso de 500,00 y no toco Deshacer, entonces tras ~5 s el aviso desaparece, Principal = 680,00, Ingresos = 0,00, Flujo neto = −120,00, y al forzar el cierre y reabrir la app el ingreso no existe (borrado definitivo, R-01).

#### MOV-07 Gestionar categorías — **M**
Como usuaria, quiero usar categorías predefinidas y adaptarlas, para clasificar mis gastos a mi manera.

Lista inicial propuesta (la definitiva y sus IDs las fija [DATA-MODEL](DATA-MODEL.md)): **Gastos** — Comida, Supermercado, Transporte, Vivienda, Servicios, Salud, Educación, Ocio, Compras, Cuidado personal, Regalos, Otros gastos. **Ingresos** — Salario, Trabajo independiente, Ventas, Intereses, Regalos recibidos, Otros ingresos.

- **CA-MOV-07-1** — Dado una instalación nueva, cuando abro Ajustes → Categorías, entonces veo dos listas separadas, Gastos e Ingresos, con las categorías iniciales.
- **CA-MOV-07-2** — Dado Ajustes → Categorías → Gastos, cuando creo "Mascotas", entonces aparece en el selector de categoría del formulario de gasto y no en el de ingreso.
- **CA-MOV-07-3** — Dado F-EJ01, cuando renombro "Comida" a "Alimentación", entonces el gasto de 120,00 muestra "Alimentación" en historial, filtros y gráfica por categoría, y no existe ninguna categoría "Comida".
- **CA-MOV-07-4** — Dado "Comida" en Gastos, cuando intento crear " comida " en Gastos, entonces se muestra V-13 y no se crea.
- **CA-MOV-07-5** — Dado F-EJ01, cuando archivo "Comida", entonces no se ofrece al crear gastos, pero el gasto de 120,00 sigue mostrándola en historial y gráfica, el filtro la ofrece como "Comida (archivada)" y editar ese gasto la conserva.

#### MOV-08 Gestionar comercios — **S**
Como usuaria, quiero que los comercios se autocompleten y poder renombrarlos o fusionarlos, para que el ranking no se fragmente por errores de escritura.

- **CA-MOV-08-1** — Dado "Café Luna" (5 gastos) y "Café Centro" (1 gasto), cuando escribo "caf" en el campo comercio, entonces se sugieren ambos con "Café Luna" primero (más usado) y tocarlo rellena el campo.
- **CA-MOV-08-2** — Dado "Café Luna" con 5 gastos, cuando lo renombro a "Cafetería Luna", entonces los 5 gastos muestran el nuevo nombre y el ranking muestra una sola fila "Cafetería Luna".
- **CA-MOV-08-3** — Dado "Cafe Luna Centro" (3 gastos, 30,00) y "Café Luna" (5 gastos, 50,00) en diciembre, cuando fusiono el primero en el segundo y confirmo "Se moverán 3 movimientos a Café Luna. No se puede deshacer.", entonces solo queda "Café Luna" con 8 gastos, y el ranking de diciembre muestra 80,00 (Importe) y 8 compras (Frecuencia).
- **CA-MOV-08-4** — Dado "Café Luna" y "Café Centro", cuando intento renombrar "Café Centro" a "cafe luna", entonces se ofrece fusionarlos en lugar de crear un duplicado.
- **CA-MOV-08-5** — Dado un gasto con comercio "Café Luna", cuando borro el comercio en la edición y guardo, entonces el gasto deja de contar en "Café Luna" y pasa a "Sin comercio".

---

### Épica BUS — Búsqueda e historial

#### BUS-01 Historial por período — **M**
Como usuaria, quiero ver mis movimientos por mes, año o rango, para revisar qué pasó en un período.

- **CA-BUS-01-1** — Dado F-EJ01, cuando abro Movimientos, entonces el período es "diciembre de 2026" y la lista muestra 3 movimientos agrupados por día, del más reciente al más antiguo: 4 dic transferencia, 3 dic gasto, 2 dic ingreso.
- **CA-BUS-01-2** — Dado dos movimientos del 2026-12-05, A con `created_at` 09:00 UTC y B con 10:00 UTC, cuando veo ese día, entonces B aparece encima de A (D-10).
- **CA-BUS-01-3** — Dado F-EJ01, cuando voy al mes anterior, entonces el período es "noviembre de 2026" y se muestra el estado vacío "No hay movimientos en noviembre de 2026." con el botón "Registrar movimiento".
- **CA-BUS-01-4** — Dado F-EJ01, cuando elijo el rango 2026-12-02 a 2026-12-03, entonces se listan el ingreso (2 dic) y el gasto (3 dic) y no la transferencia (4 dic): ambos extremos incluidos (D-10).
- **CA-BUS-01-5** — Dado un gasto registrado con fecha 2026-12-31, cuando cambio la zona horaria del dispositivo a UTC−10 y luego a UTC+14, entonces el gasto sigue en diciembre 2026 con fecha "31 dic" (D-10).
- **CA-BUS-01-6** — Dado F-EJ01, cuando veo el encabezado del historial de diciembre sin otros filtros, entonces muestra Ingresos 500,00 · Gastos 120,00 · Flujo neto 380,00, idénticos al panel (D-11).
- **CA-BUS-01-7** — Dado un conjunto de 10.000 movimientos, cuando abro Movimientos en el dispositivo de referencia (definido en [ARCHITECTURE](ARCHITECTURE.md)), entonces el primer contenido aparece en ≤ 1 s y el desplazamiento no muestra huecos en blanco.

#### BUS-02 Filtrar por cuenta, categoría, comercio y tipo — **M**
Como usuaria, quiero combinar filtros, para encontrar exactamente los movimientos que me interesan.

- **CA-BUS-02-1** — Dado F-EJ01, cuando filtro por cuenta Principal, entonces veo 3 movimientos con efectos +500,00, −120,00, −200,00 y el encabezado "Variación de la cuenta +180,00".
- **CA-BUS-02-2** — Dado F-EJ01, cuando filtro por categoría Comida, entonces veo solo el gasto de 120,00 y el encabezado Gastos 120,00.
- **CA-BUS-02-3** — Dado F-COM, cuando filtro por comercio "Café Luna", entonces veo 3 gastos y el encabezado "3 compras · Gastos 30,00".
- **CA-BUS-02-4** — Dado F-EJ01, cuando filtro por tipo Transferencia, entonces veo solo la transferencia y el encabezado indica Ingresos 0,00 · Gastos 0,00 · Flujo neto 0,00 con la nota "Las transferencias no cuentan como ingresos ni gastos".
- **CA-BUS-02-5** — Dado F-EJ01, cuando selecciono cuentas {Principal, Ahorros} y tipo {Gasto}, entonces veo solo el gasto de 120,00 (dentro de una dimensión se combina con "o"; entre dimensiones, con "y").
- **CA-BUS-02-6** — Dado 2 filtros activos, cuando miro la lista, entonces se muestran como chips con el texto de cada filtro; al tocar "Limpiar filtros" vuelven los 3 movimientos de diciembre.
- **CA-BUS-02-7** — Dado Ahorros y la categoría Comida archivadas, cuando abro Filtros, entonces aparecen como "Ahorros (archivada)" y "Comida (archivada)" y filtrar por ellas devuelve sus movimientos.
- **CA-BUS-02-8** — Dado un filtro activo, cuando abro el detalle de un movimiento y vuelvo, entonces el filtro y la posición de desplazamiento se conservan.

#### BUS-03 Búsqueda por texto — **S**
Como usuaria, quiero buscar por texto, para encontrar un movimiento sin recordar su fecha.

- **CA-BUS-03-1** — Dado un gasto con comercio "Café Luna", cuando busco "cafe" o "LUNA", entonces aparece (búsqueda sin distinguir mayúsculas ni acentos) en nota, comercio, categoría y nombre de cuenta.
- **CA-BUS-03-2** — Dado un gasto con nota "cena con Ana", cuando busco "ana", entonces aparece en resultados.
- **CA-BUS-03-3** — Dado período diciembre y un gasto "Café Luna" en noviembre y otro en diciembre, cuando busco "luna", entonces solo aparece el de diciembre (la búsqueda se combina con período y filtros).
- **CA-BUS-03-4** — Dado ninguna coincidencia, cuando busco "xyz", entonces se muestra "Ningún movimiento coincide con «xyz»." y el botón "Limpiar búsqueda".
- **CA-BUS-03-5** — Dado 10.000 movimientos, cuando dejo de escribir, entonces los resultados se actualizan en ≤ 300 ms en el dispositivo de referencia.

---

### Épica PAN — Panel y gráficas

#### PAN-01 Resumen del período — **M**
Como usuaria, quiero ver ingresos, gastos netos, flujo neto y saldo combinado por moneda del período, para saber de un vistazo cómo voy.

- **CA-PAN-01-1** — Dado F-EJ01 (caso EJ-01), cuando abro el panel de diciembre 2026, entonces muestra Ingresos XXX 500,00 (50000), Gastos XXX 120,00 (12000), Flujo neto XXX 380,00 (38000) y Saldo combinado XXX 1.380,00 (138000) (D-08).
- **CA-PAN-01-2** — Dado F-EJ01 sin la transferencia, cuando registro la transferencia de 200,00, entonces Ingresos, Gastos y Flujo neto del panel no cambian (500,00/120,00/380,00) y el combinado sigue en 1.380,00 (D-07).
- **CA-PAN-01-3** — Dado F-EJ01 más un reembolso enlazado de 20,00 el 2026-12-08, cuando abro el panel, entonces la tarjeta Gastos muestra 100,00 y el desglose "Brutos 120,00 · Reembolsos 20,00" (D-06).
- **CA-PAN-01-4** — Dado F-MM más un gasto de 1.500 YYY en Cuenta Y, cuando abro el panel, entonces hay un bloque XXX (500,00 / 120,00 / 380,00) y un bloque YYY (Ingresos 0, Gastos 1.500, Flujo neto −1.500), sin ningún total que combine monedas (D-15).
- **CA-PAN-01-5** — Dado el flujo neto YYY −1.500 de CA-PAN-01-4, entonces se muestra con signo menos visible y el lector de pantalla anuncia "Flujo neto, menos 1.500 YYY" (no solo color, D-20).
- **CA-PAN-01-6** — Dado cuentas sin movimientos en el período, cuando abro el panel, entonces se muestra el estado vacío "Aún no hay movimientos en diciembre de 2026." con "Registrar movimiento", y los saldos de cuentas siguen visibles.
- **CA-PAN-01-7** — Dado un conjunto cuyos gastos del período suman más de 2^53−1 unidades menores, cuando abro el panel, entonces la tarjeta Gastos muestra V-15 en lugar de una cifra y las demás cifras que no desbordan se muestran normalmente (D-02).
- **CA-PAN-01-8** — Dado F-EVO, cuando cambio el período a "Año 2026", entonces el panel muestra Ingresos 1.300,00, Gastos 420,00 y Flujo neto 880,00.

#### PAN-02 Evolución mensual — **M**
Como usuaria, quiero comparar ingresos, gastos y flujo neto mes a mes, para saber si mis finanzas mejoran.

- **CA-PAN-02-1** — Dado F-EVO, cuando abro Evolución mensual con diciembre 2026 seleccionado, entonces se muestran los meses desde el primero con movimientos o con apertura de cuenta (máx. 12 meses hasta el seleccionado): oct 2026 Ingresos 800,00 / Gastos 300,00 / Flujo 500,00; nov 2026 0,00 / 0,00 / 0,00; dic 2026 500,00 / 120,00 / 380,00.
- **CA-PAN-02-2** — Dado F-EVO, entonces noviembre aparece con valores 0,00 y la etiqueta "Sin movimientos" (no se omite el mes).
- **CA-PAN-02-3** — Dado F-EVO, entonces la variación de Gastos de diciembre frente a noviembre es "+120,00" sin porcentaje ("—", base 0), y la de noviembre frente a octubre es "−300,00 (−100,0 %)".
- **CA-PAN-02-4** — Dado F-EVO, entonces el saldo combinado XXX al cierre es oct 1.500,00 (1.000 + 800 − 300), nov 1.500,00 y dic 1.880,00 (1.500 + 500 − 120; la transferencia no altera el combinado) (D-07).
- **CA-PAN-02-5** — Dado F-EVO, cuando toco el mes de diciembre en la gráfica, entonces se muestra su detalle (ingresos, gastos, flujo neto y saldo al cierre); cuando toco "Ver movimientos" (o la fila de diciembre en la tabla), entonces se abre Movimientos con período diciembre 2026 y 3 movimientos; el encabezado coincide con la fila de diciembre (D-11).
- **CA-PAN-02-6** — Dado F-MM más un gasto YYY, cuando elijo la moneda YYY en el selector, entonces la evolución muestra solo datos YYY y nunca una serie que combine XXX y YYY.
- **CA-PAN-02-7** — Dado F-EVO, cuando toco "Ver como tabla", entonces aparece una tabla con columnas Mes, Ingresos, Gastos, Flujo neto, Saldo al cierre con los mismos valores de CA-PAN-02-1 y CA-PAN-02-4.
- **CA-PAN-02-8** — Dado F-EJ01 (apertura 2026-12-01) más un gasto de 30,00 en Principal con fecha 2026-11-28, cuando abro Evolución mensual en diciembre, entonces noviembre muestra Gastos 30,00 y saldo combinado al cierre −30,00 (el saldo inicial no aplica antes de la apertura), y diciembre muestra saldo al cierre 1.350,00 (R-06).

#### PAN-03 Gráfica de gastos por categoría — **M**
Como usuaria, quiero ver cómo se reparten mis gastos por categoría, para saber en qué gasto más.

- **CA-PAN-03-1** — Dado F-CAT, cuando abro Gastos por categoría, entonces se ordena de mayor a menor: Vivienda 400,00 (57,1 %), Transporte 200,00 (28,6 %), Ocio 100,00 (14,3 %); los porcentajes suman exactamente 100,0 % (mayor resto, D-03) y el total 700,00 iguala los Gastos del panel.
- **CA-PAN-03-2** — Dado F-CAT más un reembolso enlazado de 50,00 a Transporte en diciembre, entonces se muestra Vivienda 400,00 (61,5 %), Transporte 150,00 (23,1 %), Ocio 100,00 (15,4 %), suma 100,0 %, total 650,00.
- **CA-PAN-03-3** — Dado el caso de CA-PAN-03-2, cuando toco Transporte, entonces Movimientos se abre con filtro {diciembre, Transporte} y lista el gasto de 200,00 y el reembolso de 50,00, con encabezado Gastos 150,00 (D-11).
- **CA-PAN-03-4** — Dado 9 categorías con gasto en el período, entonces la gráfica muestra las 6 mayores y "Otras (3)" con la suma de las restantes; la tabla lista las 9; tocar "Otras" abre Movimientos filtrado por esas 3 categorías.
- **CA-PAN-03-5** — Dado F-CAT más un reembolso sin enlace de 30,00 en Salud en diciembre (sin gastos de Salud en el período), entonces la tabla lista "Salud −30,00" con la nota TX-10, Salud no aparece en la gráfica ni en los porcentajes, y el total de la tabla (670,00) iguala los Gastos del panel; los porcentajes de Vivienda, Transporte y Ocio siguen siendo 57,1 %, 28,6 % y 14,3 % (calculados sobre 700,00) (R-04).
- **CA-PAN-03-6** — Dado un período sin gastos, entonces se muestra "Sin gastos en {período}." en lugar de la gráfica.
- **CA-PAN-03-7** — Dado F-CAT, entonces cada barra lleva texto visible con nombre, importe y porcentaje, sin depender de una leyenda de colores (D-20).

#### PAN-04 Ranking por comercio (importe / frecuencia) — **M**
Como usuaria, quiero ver en qué comercios gasto más dinero y en cuáles compro más veces, para detectar hábitos.

- **CA-PAN-04-1** — Dado F-COM, cuando abro el ranking en modo Importe (por defecto), entonces el orden es 1 Super Norte 200,00 · 2 Café Luna 30,00 · 3 Farmacia Sol 25,00.
- **CA-PAN-04-2** — Dado F-COM, cuando cambio a Frecuencia, entonces el orden es 1 Café Luna 3 compras · 2 Farmacia Sol 2 compras · 3 Super Norte 1 compra.
- **CA-PAN-04-3** — Dado F-COM más un reembolso enlazado de 10,00 a un gasto de Café Luna en diciembre, entonces Importe muestra Super Norte 200,00 · Farmacia Sol 25,00 · Café Luna 20,00, y Frecuencia sigue mostrando Café Luna 3 compras en primer lugar (D-06).
- **CA-PAN-04-4** — Dado F-COM más "Kiosco Mar" con 2 gastos que suman 25,00, entonces en ambos modos Farmacia Sol aparece antes que Kiosco Mar (empate de importe → más compras; empate de compras → mayor importe; empate total → orden alfabético).
- **CA-PAN-04-5** — Dado F-COM, entonces bajo el ranking se muestra "XXX 40,00 en 2 gastos sin comercio" tocable; la suma ranking + sin comercio (295,00) iguala los Gastos del panel.
- **CA-PAN-04-6** — Dado F-COM en modo Frecuencia, cuando toco Café Luna, entonces Movimientos se abre con filtro {diciembre, Café Luna} y lista 3 gastos que suman 30,00 (D-11).
- **CA-PAN-04-7** — Dado el modo Frecuencia seleccionado, cuando abro un comercio y vuelvo, entonces el modo sigue en Frecuencia; el control es un selector segmentado con textos "Importe" y "Frecuencia" y el lector de pantalla anuncia cuál está seleccionado.
- **CA-PAN-04-8** — Dado comercios con gastos en XXX y en YYY, entonces hay un ranking por moneda y ningún comercio suma importes de monedas distintas.

#### PAN-05 Profundizar: de la cifra a los movimientos — **M**
Como usuaria, quiero tocar cualquier cifra y ver los movimientos que la forman, para confiar en ella y corregir errores.

- **CA-PAN-05-1** — Dado F-EJ01, cuando toco Ingresos en el panel, entonces Movimientos se abre con chips "Diciembre 2026 · Ingresos", 1 movimiento de 500,00 y encabezado 500,00.
- **CA-PAN-05-2** — Dado F-EJ01, cuando toco Gastos, entonces se abre con filtro {diciembre, tipos gasto y reembolso}, 1 gasto de 120,00 y encabezado 120,00.
- **CA-PAN-05-3** — Dado F-EJ01, cuando toco Flujo neto, entonces se abre con filtro {diciembre, tipos ingreso, gasto y reembolso}: 2 movimientos (+500,00, −120,00) cuya suma con signo es 380,00; la transferencia no se lista.
- **CA-PAN-05-4** — Dado F-EJ01, cuando toco el saldo de Principal, entonces se abre el detalle de la cuenta con "Saldo inicial 1.000,00" y 3 movimientos cuya suma da 1.180,00.
- **CA-PAN-05-5** — Dado el historial abierto desde una cifra, cuando modifico o quito un chip, entonces la lista y el encabezado se recalculan; al volver, el panel conserva el período previo.
- **CA-PAN-05-6** — Dado 1.000 conjuntos de datos generados al azar (cuentas en 2 monedas, los 4 tipos, reembolsos enlazados, cuentas archivadas), cuando se compara cada cifra del panel (ingresos, gastos, flujo neto, cada categoría, cada comercio, cada mes) con la suma de la lista que devuelve su `MovementFilter`, entonces hay 0 diferencias (D-11).

---

### Épica DAT — Datos y privacidad

#### DAT-01 Persistencia local y funcionamiento offline — **M**
Como usuaria, quiero que mis datos se guarden en el teléfono y la app funcione sin conexión, para usarla en cualquier lugar sin depender de internet.

- **CA-DAT-01-1** — Dado un dispositivo en modo avión desde la instalación, cuando completo el onboarding y registro los movimientos de EJ-01, entonces todo funciona sin mensajes de conexión y el panel muestra 500,00 / 120,00 / 380,00 y combinado 1.380,00.
- **CA-DAT-01-2** — Dado F-EJ01 registrado en modo avión, cuando fuerzo el cierre de la app y la reabro sin conexión, entonces Principal = 1.180,00, Ahorros = 200,00, hay 3 movimientos y el panel muestra 500,00 / 120,00 / 380,00.
- **CA-DAT-01-3** — Dado F-EJ01, cuando reinicio el dispositivo y abro la app sin conexión, entonces los datos son idénticos a CA-DAT-01-2.
- **CA-DAT-01-4** — Dado una transferencia de 200,00 en curso, cuando se interrumpe la escritura (cierre forzado o fallo inyectado), entonces al reabrir o existe la transferencia con ambos efectos (Principal 1.180,00 y Ahorros 200,00) o no existe (Principal 1.380,00 y Ahorros 0,00); nunca solo uno (D-04).
- **CA-DAT-01-5** — Dado datos creados con la versión N, cuando actualizo a la versión N+1 con migración de esquema, entonces número de cuentas, movimientos y todos los saldos coinciden con los previos; si la migración falla, no se borran datos y se muestra "No pudimos actualizar tus datos. Tu información sigue en el teléfono." (D-16).
- **CA-DAT-01-6** — Dado una sesión E2E con inspector de red, cuando recorro todos los flujos de §5, entonces la app no envía ninguna petición con datos de la persona usuaria y ninguna función del MVP requiere red (D-16; lista de dominios permitidos, si existiera alguno, en [RELEASE](RELEASE.md)).

#### DAT-02 Exportar CSV — **M**
Como usuaria, quiero exportar mis datos a CSV, para tener una copia, analizarlos en una hoja de cálculo y poder llevarlos a otro dispositivo en el futuro.

- **CA-DAT-02-1** — Dado F-EJ01 con Ahorros archivada, cuando toco Ajustes → Exportar CSV → Exportar, entonces se generan un CSV de movimientos (encabezado + 3 filas) y uno de cuentas (encabezado + 2 filas, Ahorros incluida) y se abre la hoja de compartir del sistema.
- **CA-DAT-02-2** — Dado F-EJ01, cuando exporto dos veces sin cambios, entonces ambos CSV tienen las mismas filas con los mismos ids estables y la misma versión de formato (D-17; columnas exactas en [DATA-MODEL](DATA-MODEL.md)).
- **CA-DAT-02-3** — Dado F-EJ01, cuando sumo los montos del CSV por tipo, entonces income = 50000, expense = 12000, transfer = 20000 unidades menores (o su equivalente decimal exacto según el formato de DATA-MODEL), sin redondeos.
- **CA-DAT-02-4** — Dado un comercio `Café, "Luna"` y una nota con salto de línea, cuando exporto y vuelvo a leer el CSV con un lector conforme a RFC 4180 en UTF-8, entonces ambos textos son idénticos a los originales.
- **CA-DAT-02-5** — Dado un comercio `=1+1`, cuando abro el CSV exportado en una hoja de cálculo, entonces la celda muestra el texto y no evalúa una fórmula (regla de neutralización definida en DATA-MODEL).
- **CA-DAT-02-6** — Dado una instalación sin cuentas ni movimientos, cuando abro Exportar CSV, entonces el botón está deshabilitado con "No hay datos para exportar.".
- **CA-DAT-02-7** — Dado modo avión, cuando exporto, entonces los archivos se generan igual (la hoja de compartir puede ofrecer solo destinos locales).
- **CA-DAT-02-8** — Dado una exportación completada, entonces se muestra TX-12 sobre el cuidado del archivo.

#### DAT-03 Privacidad en la app y borrado total — **M**
Como usuaria, quiero entender qué pasa con mis datos y poder borrarlos todos, para decidir con confianza.

- **CA-DAT-03-1** — Dado Ajustes → Privacidad y datos, entonces la pantalla contiene estas 4 afirmaciones: (1) sin cuenta, los datos se guardan solo en este dispositivo; (2) con cuenta, se guarda una copia cifrada en tránsito y en reposo en nuestro servidor (Supabase), visible solo para tu cuenta, y no se venden ni se comparten con terceros para publicidad; (3) para cambiar de teléfono basta con iniciar sesión, también entre Android e iPhone; (4) cómo exportar a CSV y cómo eliminar la cuenta (texto TX-11, D-17, D-21).
- **CA-DAT-03-2** — Dado F-EJ01, cuando elijo "Borrar todos los datos", entonces se muestra TX-09 con botón "Exportar antes" y un campo que exige escribir `BORRAR`; el botón Borrar solo se habilita con ese texto exacto; al confirmar quedan 0 cuentas, 0 movimientos, 0 comercios, 0 instituciones, las categorías vuelven a la lista inicial y se muestra el onboarding.
- **CA-DAT-03-3** — Dado el diálogo de borrado, cuando toco Cancelar o escribo `borrar ya`, entonces no se borra nada y Principal sigue en 1.180,00.
- **CA-DAT-03-4** — Dado un borrado total completado, cuando fuerzo el cierre y reabro la app, entonces aparece el onboarding y no hay datos previos.
- **CA-DAT-03-5** — Dado la versión candidata a tienda, cuando se compara la pantalla de privacidad con las declaraciones de privacidad de [RELEASE](RELEASE.md), entonces no hay contradicciones (revisión con lista de comprobación).

#### DAT-04 Onboarding inicial — **M**
Como persona que instala la app, quiero elegir mi moneda y crear mi primera cuenta en menos de un minuto, para empezar a registrar enseguida.

- **CA-DAT-04-1** — Dado una instalación nueva, cuando abro la app, entonces recorro como máximo 3 pantallas (Bienvenida → Moneda → Primera cuenta) y termino en el panel. La Bienvenida ofrece "Empezar" y "Ya tengo cuenta" (DAT-05); al terminar, el panel muestra una vez la invitación TX-18 a crear cuenta.
- **CA-DAT-04-2** — Dado un dispositivo cuya región tiene una moneda ISO 4217 asociada, cuando llego a Moneda, entonces esa moneda está preseleccionada y puedo buscar y elegir cualquier otra por código o nombre; dado una región sin correspondencia, no hay preselección y "Continuar" está deshabilitado hasta elegir.
- **CA-DAT-04-3** — Dado moneda por defecto XXX, cuando creo la primera cuenta Efectivo "Efectivo" con saldo 50,00, entonces Cuentas muestra Efectivo XXX 50,00 y el formulario de nueva cuenta preselecciona XXX.
- **CA-DAT-04-4** — Dado el onboarding en la pantalla Moneda, cuando fuerzo el cierre y reabro, entonces el onboarding empieza de nuevo y no existe ninguna cuenta.
- **CA-DAT-04-5** — Dado el onboarding completado, cuando fuerzo el cierre y reabro, entonces se abre el panel y no el onboarding.
- **CA-DAT-04-6** — Dado la pantalla Primera cuenta con XXX, cuando escribo saldo `50,505`, entonces se muestra V-01 y "Empezar" queda deshabilitado.

#### DAT-05 Crear cuenta e iniciar sesión — **M** (D-21)
Como usuaria, quiero crear una cuenta con mi correo, Apple o Google, para que mis datos queden respaldados y no dependan de este teléfono.

- **CA-DAT-05-1** — Dado la app sin sesión, cuando toco Ajustes → Cuenta, entonces veo "Continuar con correo" (con la opción "Con código" o "Con contraseña", D-22), "Continuar con Apple" (solo en iOS) y "Continuar con Google", y el texto TX-19 explica que la app funciona igual sin cuenta.
- **CA-DAT-05-2** — Dado "Continuar con correo", cuando escribo mi correo, recibo un código de 6 dígitos y lo introduzco correctamente, entonces la sesión queda iniciada y Ajustes → Cuenta muestra el correo y "Sincronizado" con la hora.
- **CA-DAT-05-3** — Dado un código incorrecto o caducado, cuando lo introduzco, entonces se muestra un error y no se inicia sesión; los datos locales no cambian.
- **CA-DAT-05-4** — Dado F-EJ01 creado sin cuenta, cuando creo la cuenta, entonces todos los movimientos se suben y otro dispositivo que inicie sesión ve los mismos saldos (CA-DAT-06-1).
- **CA-DAT-05-5** — Dado la sesión iniciada, cuando cierro y reabro la app sin conexión, entonces sigo con la sesión iniciada y puedo registrar movimientos; el estado muestra "Pendiente de sincronizar".
- **CA-DAT-05-7** — Dado "Con contraseña", cuando escribo un correo sin cuenta, una cuenta sin contraseña o una contraseña incorrecta, entonces veo "Correo o contraseña incorrectos. Si aún no tienes contraseña, entra con un código y créala en Cuenta." sin que se revele si la cuenta existe, y no se inicia sesión. "¿Olvidaste tu contraseña? Entra con un código" cambia a "Con código".
- **CA-DAT-05-8** — Dado la sesión iniciada con correo, cuando toco "Crear o cambiar contraseña" y escribo dos veces una contraseña de 8 a 72 caracteres, entonces se guarda y puedo entrar después con correo y contraseña; si es más corta, si no coinciden o si es igual a la actual, veo el error y no cambia nada. El código por correo sigue funcionando.
- **CA-DAT-05-6** — Dado la app sin sesión y con al menos 10 movimientos, entonces el panel muestra el aviso TX-18 "Tus datos solo están en este teléfono"; se puede descartar y no reaparece hasta 30 días después.

#### DAT-06 Sincronizar y recuperar en un teléfono nuevo — **M** (D-21)
Como usuaria, quiero que al iniciar sesión en un teléfono nuevo aparezcan todos mis datos, para no perder nada al cambiar de celular, también entre Android e iPhone.

- **CA-DAT-06-1** — Dado F-EJ01 sincronizado desde el teléfono A, cuando instalo la app en el teléfono B (otra plataforma) y elijo "Ya tengo cuenta" e inicio sesión, entonces B muestra Principal 1.180,00, Ahorros 200,00, combinado 1.380,00 y flujo neto 380,00, con los mismos 3 movimientos, categorías y comercios.
- **CA-DAT-06-2** — Dado A y B con sesión, cuando registro en A un gasto de 30,00 con conexión, entonces B lo muestra como mucho 1 minuto después de abrirse o volver a primer plano (o al instante con "Sincronizar ahora").
- **CA-DAT-06-3** — Dado A sin conexión, cuando registro 3 movimientos y luego recupero la conexión, entonces se suben solos sin intervención y el estado pasa de "Pendiente de sincronizar (3)" a "Sincronizado".
- **CA-DAT-06-4** — Dado un movimiento borrado en A, cuando B sincroniza, entonces desaparece también en B y los saldos de ambos coinciden.
- **CA-DAT-06-5** — Dado que A y B editan el mismo movimiento sin conexión, cuando ambos sincronizan, entonces los dos quedan con la versión de la edición más reciente (LWW, EJ-S1) y los saldos coinciden.
- **CA-DAT-06-6** — Dado que una sincronización deja un reembolso mayor que su gasto (edición concurrente), entonces aparece "Revisar conflictos (1)" con el movimiento afectado y no se corrige nada en silencio.
- **CA-DAT-06-7** — Dado la sincronización en curso, entonces la interfaz nunca se bloquea y registrar un gasto sigue costando ≤ 3 toques.

#### DAT-07 Cerrar sesión y eliminar la cuenta — **M** (D-21)
Como usuaria, quiero cerrar sesión o eliminar mi cuenta y sus datos del servidor, para tener el control.

- **CA-DAT-07-1** — Dado la sesión iniciada sin cambios pendientes, cuando toco "Cerrar sesión", entonces elijo "Conservar los datos en este teléfono" (queda en modo local) o "Borrar los datos de este teléfono" (queda vacío, con onboarding); en ambos casos los datos siguen en la nube.
- **CA-DAT-07-2** — Dado cambios pendientes de subir, cuando toco "Cerrar sesión", entonces se avisa con TX-20 "Tienes N cambios sin subir" y se ofrece "Sincronizar y cerrar sesión".
- **CA-DAT-07-3** — Dado Ajustes → Cuenta → "Eliminar cuenta", cuando confirmo escribiendo `ELIMINAR`, entonces se borran la cuenta y todos sus datos del servidor y se pregunta qué hacer con los datos locales; iniciar sesión de nuevo con ese correo crea una cuenta vacía.
- **CA-DAT-07-4** — Dado la página web pública de eliminación de cuenta (requisito de Google Play), entonces explica cómo pedir la eliminación sin tener la app instalada y qué datos se borran.

## 7. Accesibilidad

Objetivo: WCAG 2.2 AA aplicado a móvil (D-20). Se verifica con TalkBack (Android) y VoiceOver (iOS), Accessibility Scanner / Accessibility Inspector y revisión manual en cada versión candidata.

### 7.1 Requisitos generales

| ID | Requisito | Verificación |
|---|---|---|
| A11Y-01 | Todo elemento interactivo tiene nombre, rol y estado accesibles. P. ej. "+" se anuncia "Nuevo movimiento, botón"; el selector de tipo, "Gasto, seleccionado, 1 de 4". | Recorrido con lector de pantalla en cada pantalla de §4: 0 elementos sin etiqueta. |
| A11Y-02 | Objetivos táctiles ≥ 44×44 pt (iOS) / 48×48 dp (Android), incluidas filas de categoría, chips y teclas del teclado numérico. | Accessibility Scanner / Inspector: 0 avisos de tamaño. |
| A11Y-03 | Contraste ≥ 4,5:1 en texto normal, ≥ 3:1 en texto grande y en elementos gráficos (barras, bordes de campos, iconos con significado), en tema claro y oscuro si existe. | Medición de pares de color del sistema de diseño: 0 fallos. |
| A11Y-04 | Escala de fuente del sistema hasta 200 % (Dynamic Type / Tamaño de fuente): sin texto cortado ni superpuesto; los importes nunca se truncan con "…" (se envuelven o reducen el diseño a una columna). | Capturas de las pantallas de §4 al 100 % y 200 % en Android e iOS: 0 importes truncados. |
| A11Y-05 | Información nunca solo por color: ingresos/gastos llevan signo (+/−) y texto o icono; la deuda de tarjeta se rotula "Deuda"; valores negativos con signo menos. | Revisión en escala de grises de Panel, Movimientos y Cuentas: todo distinguible. |
| A11Y-06 | Lectura de importes: etiqueta accesible con moneda, signo y contexto, p. ej. "Tarjeta A, deuda 300,00 XXX"; "Flujo neto, menos 1.500 YYY". | Lector de pantalla en CTA-05 y PAN-01. |
| A11Y-07 | Orden de foco lógico (arriba-abajo, inicio-fin); al abrir un modal el foco va a su título; al cerrarlo vuelve al elemento que lo abrió; tras guardar se anuncia "Gasto guardado". | Recorrido con lector y con teclado/switch externo. |
| A11Y-08 | Errores de validación anunciados y asociados a su campo; el foco va al primer campo con error al tocar Guardar. | CA-MOV-01-2 y CA-MOV-01-4 con lector activo. |
| A11Y-09 | Tiempo: el aviso "Deshacer" dura ~5 s (R-01) y no se cierra solo con lector de pantalla activo (WCAG 2.2.1); al aparecer, el lector anuncia "Gasto eliminado. Acción Deshacer disponible". | CA-MOV-06-3. |
| A11Y-10 | Se respeta "Reducir movimiento": sin animaciones de gráficas ni transiciones decorativas. | Con el ajuste activo, 0 animaciones no esenciales. |
| A11Y-11 | Sin gestos exclusivos: toda acción por deslizamiento (p. ej. borrar) tiene alternativa con botón (WCAG 2.5.1, 2.5.7). | Eliminar y Archivar alcanzables sin deslizar. |
| A11Y-12 | Orientación: no se bloquea salvo justificación registrada (WCAG 1.3.4); ver §10. | Prueba en horizontal o excepción documentada. |

### 7.2 Gráficas

| ID | Requisito | Verificación |
|---|---|---|
| A11Y-G1 | Cada gráfica tiene alternativa tabular accesible ("Ver como tabla") con encabezados de columna y los mismos valores. | CA-PAN-02-7; tabla equivalente en PAN-03 y PAN-04. |
| A11Y-G2 | Resumen para lector de pantalla en el contenedor de la gráfica, p. ej.: "Gastos por categoría, diciembre de 2026, total 700,00 XXX. Vivienda 400,00, 57,1 por ciento; Transporte 200,00, 28,6 por ciento; Ocio 100,00, 14,3 por ciento." | Con F-CAT, el anuncio contiene las 3 categorías con importe y porcentaje. |
| A11Y-G3 | Cada barra/segmento es enfocable y tocable individualmente y anuncia nombre, importe y porcentaje (o compras en Frecuencia). | Navegación por elementos en PAN-03 y PAN-04. |
| A11Y-G4 | Etiquetas de texto directas en barras; colores de categoría también diferenciados por posición/orden; no se depende de leyenda. | CA-PAN-03-7. |
| A11Y-G5 | Forma preferida: barras horizontales (legibles a 200 %); tipo final sujeto al spike de gráficas de M0 (D-18). | Revisión de diseño tras el spike. |

### 7.3 Requisitos por pantalla

| Pantalla | Requisitos específicos |
|---|---|
| Onboarding | Selector de moneda buscable por texto y navegable con lector; cada moneda anuncia código y nombre ("XXX, sin moneda"); botón Continuar anuncia por qué está deshabilitado. |
| Panel | Cada tarjeta es un único elemento enfocable con etiqueta completa y pista "Toca dos veces para ver los movimientos"; el desglose de Gastos se lee dentro de la tarjeta. |
| Nuevo movimiento | Teclado numérico con teclas etiquetadas ("coma decimal", "borrar"); el monto escrito se anuncia formateado; la fila de categorías frecuentes es una lista con posición ("Transporte, 2 de 6"). |
| Movimientos | Cada fila anuncia fecha, tipo, descripción, cuenta e importe con signo en una sola lectura; encabezados de día marcados como encabezado; chips de filtro con acción "quitar filtro". |
| Cuentas | Grupos (moneda, institución, Archivadas) como encabezados; la sección Archivadas anuncia "plegada/desplegada". |
| Ajustes → Borrar datos | El campo de confirmación anuncia la palabra exigida; el resultado se anuncia ("Datos borrados"). |

## 8. Contenido y formato

### 8.1 Números, monedas y fechas

- Formato según la configuración regional del dispositivo mediante `Intl.NumberFormat` / `Intl.DateTimeFormat` (separadores de miles y decimales, orden de símbolo y número). Nunca se fija un país.
- Decimales mostrados = exponente de la moneda (D-01): XXX `1.180,00`, YYY `5.000`, una moneda de exponente 3 `1,250`.
- Símbolo o código: se usa el símbolo local de la moneda; si la persona tiene cuentas en más de una moneda, se muestra **siempre el código ISO** (evita confusiones entre monedas con el mismo símbolo).
- Negativos: signo menos tipográfico visible (−) más contexto textual ("Deuda", "Flujo neto negativo"); nunca solo rojo.
- Porcentajes: 1 decimal, redondeo "half away from zero" y mayor resto para repartos (D-03).
- Entrada de montos: teclado numérico con el separador decimal de la configuración regional; se acepta pegar texto solo si se interpreta sin ambigüedad (V-16); decimales de más se rechazan (V-01).
- Fechas: formato corto local en listas ("3 dic"), largo en encabezados ("diciembre de 2026"); "Hoy" y "Ayer" en el historial. Las fechas de movimiento son fechas civiles (D-10), sin hora visible.

### 8.2 Textos clave de UX

| ID | Contexto | Texto |
|---|---|---|
| TX-01 | Aviso tras guardar | "Gasto guardado" / "Ingreso guardado" / "Transferencia guardada" / "Reembolso guardado" |
| TX-02 | Ayuda en Pagar tarjeta | "Pagar la tarjeta no es un gasto: tus compras ya se contaron cuando las hiciste." |
| TX-03 | Ayuda en Reembolso | "Un reembolso reduce tus gastos del período en que lo recibes. No es un ingreso." |
| TX-04 | (Retirado por R-01: borrar un movimiento simple no muestra diálogo; se usa TX-05.) | — |
| TX-05 | Aviso con deshacer (~5 s, R-01) | "{Tipo} eliminado · Deshacer" |
| TX-06 | Confirmar eliminación de gasto con reembolsos (única confirmación de borrado de movimiento, R-01) | "¿Eliminar este gasto de {importe}? Tiene {n} reembolso(s) enlazado(s) ({importe}). Se conservarán, sin enlace." · Botones: "Eliminar" / "Cancelar" |
| TX-07 | Archivar con saldo ≠ 0 | "{Cuenta} tiene un saldo de {importe}. Si la archivas, no podrás usarla en nuevos movimientos, pero su saldo seguirá contando en tu total y su historial seguirá visible. Puedes desarchivarla cuando quieras." · Botones: "Archivar" / "Cancelar" |
| TX-08 | Archivar con saldo 0 | "¿Archivar {cuenta}? Su historial seguirá visible y podrás desarchivarla." |
| TX-09 | Borrado total | "Se borrarán todas tus cuentas, movimientos, categorías personalizadas y comercios de este teléfono. No se puede deshacer. Si iniciaste sesión, se cerrará la sesión y la copia de tu cuenta se conserva (para borrarla, elimina la cuenta). Te recomendamos exportar antes. Escribe BORRAR para confirmar." |
| TX-10 | Gasto neto negativo | "Los reembolsos superan a los gastos en este período." |
| TX-11 | Respaldo y cambio de dispositivo | Con cuenta: "Tus datos están respaldados en tu cuenta. Al cambiar de teléfono, instala Finance Girl e inicia sesión." Sin cuenta: "Tus datos viven solo en este teléfono. Crea una cuenta para no perderlos al cambiar de teléfono, o exporta un CSV de vez en cuando." |
| TX-12 | Tras exportar | "Guarda este archivo en un lugar seguro: contiene tu información financiera." |
| TX-13 | Transferencia entre monedas | Texto de V-07. |
| TX-15 | Fecha anterior a la apertura (R-06) | "Esta fecha es anterior a la apertura de {cuenta} ({fecha}). El saldo inicial cuenta desde la apertura; este movimiento se sumará igualmente." |
| TX-16 | Combinado con cuentas archivadas (R-07) | "Incluye {importe} en cuentas archivadas" |
| TX-17 | Etiqueta de fecha futura (R-05) | "Fecha futura" (lectura accesible: "Fecha futura, cuenta en tu saldo desde el {fecha}") |
| TX-14 | Recordatorio de respaldo (Could) | Solo sin cuenta: tras 30 días sin exportar y con ≥ 50 movimientos, aviso descartable en Ajustes: "Hace 30 días que no exportas tus datos." |
| TX-18 | Invitación a crear cuenta (D-21) | "Tus datos solo están en este teléfono. Crea una cuenta para no perderlos si lo cambias o lo pierdes." Botones: "Crear cuenta" / "Ahora no" |
| TX-19 | Explicación de la cuenta | "Con una cuenta, tus datos se guardan de forma segura y aparecen al iniciar sesión en otro teléfono, sea Android o iPhone. Sin cuenta, la app funciona igual, pero solo en este teléfono." |
| TX-20 | Cerrar sesión con cambios pendientes | "Tienes {n} cambios sin subir. Si cierras sesión ahora, solo quedarán en este teléfono." Botones: "Sincronizar y cerrar sesión" / "Cancelar" |

Tono: claro, directo, en segunda persona ("tú"), sin jerga financiera; "Flujo neto" se acompaña de ayuda "Ingresos menos gastos del período; no incluye transferencias".

## 9. Métricas de éxito del MVP

Medibles **sin analítica de terceros** (D-16): pruebas moderadas, testers internos (canales de prueba de las tiendas) y datos agregados que ofrecen las propias consolas de las tiendas (sujeto a lo que confirme [RELEASE](RELEASE.md)).

| ID | Métrica | Objetivo M1 | Cómo se mide |
|---|---|---|---|
| MET-01 | Tiempo para registrar un gasto (desde tocar "+" hasta la confirmación) | Mediana ≤ 10 s; ≤ 3 toques sin contar dígitos | Prueba moderada, 6–8 participantes, cronómetro y grabación de pantalla con consentimiento. |
| MET-02 | Éxito de tareas clave sin ayuda: registrar gasto, transferencia, pago de tarjeta, reembolso; responder "¿en qué comercio compraste más veces?"; "¿cuánto tienes en total?" | ≥ 90 % de tareas completadas | Misma prueba moderada. |
| MET-03 | Comprensión del modelo | ≥ 80 % explica correctamente que pagar la tarjeta no es un gasto y que la transferencia no cambia el flujo neto | Pregunta tras la tarea. |
| MET-04 | Tiempo de onboarding | Mediana ≤ 60 s | Prueba moderada. |
| MET-05 | Exactitud percibida | Testers internos concilian la app con un extracto real durante 2 semanas: 100 % de diferencias explicadas por registro, 0 por cálculo | Diario de tester + revisión de casos reportados. |
| MET-06 | Usabilidad | SUS ≥ 75 | Cuestionario tras 2 semanas de uso, ≥ 10 testers internos. |
| MET-07 | Hábito (autoinformado) | ≥ 60 % de testers registran movimientos ≥ 4 de 7 días | Encuesta semanal o recuento voluntario a partir de su CSV exportado. |
| MET-08 | Accesibilidad | 0 bloqueos en los flujos F-01..F-14 con TalkBack y VoiceOver; 0 fallos A11Y-02/03/04 | Auditoría manual por versión candidata. |
| MET-09 | Corrección de cálculo | 0 diferencias en CA-PAN-05-6 y 100 % de criterios U/I de §11 en verde | CI. |
| MET-10 | Estabilidad | ≥ 99,5 % de sesiones sin fallo en el periodo de pruebas internas | Datos agregados de Play Console / App Store Connect (sin SDK de terceros), si Frente 4 confirma su uso. |
| MET-11 | Publicación | Aprobación en Google Play y App Store en ≤ 2 envíos cada una | Registro de envíos. |

## 10. Preguntas abiertas de producto

| ID | Pregunta | Impacto | Propuesta / dueño |
|---|---|---|---|
| PQ-01 | **País de lanzamiento** | Requisitos legales y de tienda, idioma, ejemplos, moneda preseleccionada | Decisión abierta — Coordinador con Frente 4. |
| PQ-02 | **Moneda principal** | Moneda preseleccionada en onboarding, ejemplos, pruebas con usuarios | Decisión abierta; mientras tanto se deduce de la región del dispositivo (CA-DAT-04-2). |
| PQ-03 | Idiomas del MVP (¿solo español? ¿inglés?) | Textos, longitud de etiquetas, pruebas | Proponemos español + preparar i18n desde M0. |
| PQ-04 | Marca y tono "Finance Girl": ¿público femenino explícito o generalista? | Personas, ilustraciones, texto de tiendas | Coordinador. |
| PQ-05 | Movimientos con fecha futura: ¿se permiten y cómo cuentan en el saldo actual? | CA-CTA-05-6 | **Resuelta → R-05.** |
| PQ-06 | ¿Se permite cambiar el tipo de un movimiento entre gasto e ingreso? | CA-MOV-05-6 | Propuesta: sí; transferencia y reembolso, no. |
| PQ-07 | Lista inicial de categorías y su traducción | MOV-07 | Frente 2 fija la lista semilla. |
| PQ-08 | ¿Bloqueo con biometría/PIN en M1? | Privacidad percibida | Propuesta: Could en M1 o M2. |
| PQ-09 | Tarjeta con saldo a favor inicial (deuda negativa) | CTA-01 | Propuesta: no en M1; se resuelve con un pago posterior. |
| PQ-10 | Orientación horizontal y tablets | A11Y-12, diseño | Frente 3: soportar o documentar excepción. |
| PQ-11 | Tema oscuro en M1 | Contraste (A11Y-03) | Propuesta: seguir el tema del sistema. |
| PQ-12 | Saldo de una cuenta antes de su `opening_date` (evolución mensual) | PAN-02 | **Resuelta → R-06.** |
| PQ-13 | Recordatorio de respaldo (TX-14) | DAT-03 | Could; validar en prueba con usuarios. |

## 11. Matriz de trazabilidad

Tipos: **U** unitaria de dominio (`src/domain`, TS puro, D-18) · **I** integración (persistencia SQLite + dominio, o pantalla con datos reales) · **E** E2E en emulador/dispositivo Android e iOS (herramienta según [ARCHITECTURE](ARCHITECTURE.md)) · **M** manual (lector de pantalla, prueba moderada, revisión).

| Historia | Prio | Criterios | U | I | E | M |
|---|---|---|---|---|---|---|
| CTA-01 | M | CA-CTA-01-1..8 | 2, 5, 6, 8 | 4, 7 | 1, 3 | — |
| CTA-02 | M | CA-CTA-02-1..6 | 2 | 1, 3, 5, 6 | 4 | — |
| CTA-03 | M | CA-CTA-03-1..6 | 3 | 2, 4, 5, 6 | 1, 3 | — |
| CTA-04 | S | CA-CTA-04-1..4 | 2 | 1, 3, 4 | — | — |
| CTA-05 | M | CA-CTA-05-1..8 | 1, 2, 3, 4, 5, 6, 7 | 3, 8 | 1 | — |
| MOV-01 | M | CA-MOV-01-1..10 | 4, 5, 6, 8, 9, 10 | 2, 3, 7 | 1 | 1 (tiempo, MET-01) |
| MOV-02 | M | CA-MOV-02-1..4 | 1, 4 | 2, 3 | — | — |
| MOV-03 | M | CA-MOV-03-1..6 | 1, 2, 5, 6 | 3, 4 | 5 | — |
| MOV-04 | M | CA-MOV-04-1..8 | 2, 3, 4, 5, 7 | 1, 6, 8 | 2 | — |
| MOV-05 | M | CA-MOV-05-1..7 | 1, 2, 3, 4, 5, 6 | 7 | 1 | — |
| MOV-06 | M | CA-MOV-06-1..7 | 1, 4, 5 | 2, 6 | 1, 2, 7 | 3 (lector) |
| MOV-07 | M | CA-MOV-07-1..5 | 4 | 1, 2, 3, 5 | — | — |
| MOV-08 | S | CA-MOV-08-1..5 | 1, 3, 4 | 2, 5 | — | — |
| BUS-01 | M | CA-BUS-01-1..7 | 2, 4, 5, 6 | 1, 3, 7 | 1 | — |
| BUS-02 | M | CA-BUS-02-1..8 | 1, 2, 3, 4, 5 | 6, 7, 8 | — | — |
| BUS-03 | S | CA-BUS-03-1..5 | 1, 2 | 3, 4, 5 | — | — |
| PAN-01 | M | CA-PAN-01-1..8 | 1, 2, 3, 4, 7, 8 | 6 | 1 | 5 (lector) |
| PAN-02 | M | CA-PAN-02-1..8 | 1, 2, 3, 4, 8 | 5, 6, 7 | — | — |
| PAN-03 | M | CA-PAN-03-1..7 | 1, 2, 4, 5 | 3, 6 | — | 7 |
| PAN-04 | M | CA-PAN-04-1..8 | 1, 2, 3, 4, 5, 8 | 6 | — | 7 (lector) |
| PAN-05 | M | CA-PAN-05-1..6 | 6 (propiedades) | 1, 2, 3, 4, 5 | 1 | — |
| DAT-01 | M | CA-DAT-01-1..6 | — | 4, 5 | 1, 2, 3, 6 | — |
| DAT-02 | M | CA-DAT-02-1..8 | 3, 5 | 2, 4, 6, 8 | 1, 7 | — |
| DAT-03 | M | CA-DAT-03-1..5 | — | 2, 3 | 4 | 1, 5 |
| DAT-04 | M | CA-DAT-04-1..6 | 6 | 2, 3 | 1, 4, 5 | — |
| DAT-05 | M | CA-DAT-05-1..6 | — | 3, 4 | 1, 2, 5, 6 | — |
| DAT-06 | M | CA-DAT-06-1..7 | 5, 6 (motor de sincronización) | 2, 3, 4 | 1, 7 | — |
| DAT-07 | M | CA-DAT-07-1..4 | — | 1, 2, 3 | 1 | 4 |

Notas:
- Cada criterio con cifras de EJ-01 (CA-CTA-05-1, CA-MOV-03-1, CA-PAN-01-1) debe tener, además, una prueba U que use exactamente los valores en unidades menores de D-08.
- Los requisitos A11Y-xx de §7 se verifican como **M** en cada versión candidata (MET-08).
- El Frente 2 enlaza sus ejemplos EJ-xx y CALC-xx a estos criterios en [DATA-MODEL](DATA-MODEL.md).

## 12. Discrepancias propuestas al coordinador

Ninguna decisión D-xx se cambió unilateralmente. Las siete propuestas fueron **aceptadas por el coordinador** como decisiones vinculantes R-01..R-07 y ya están aplicadas en este documento. No quedan discrepancias abiertas.

| # | Decisión afectada | Estado | Resolución vinculante | Aplicada en |
|---|---|---|---|---|
| DP-01 | D-12 | **Resuelta → R-01** | Borrar un movimiento simple no muestra diálogo: se elimina y aparece "Deshacer" (~5 s). Confirmación solo para gasto con reembolsos enlazados y para el borrado total. | F-08, CA-MOV-06-1, -3, -4, -5, -6, -7, A11Y-09, TX-04 (retirado), TX-05, TX-06 |
| DP-02 | D-06 | **Resuelta → R-02** | Todo reembolso (enlazado o no) requiere categoría de gasto. | F-06, V-05, CA-MOV-04-5, CA-MOV-04-8 |
| DP-03 | D-06 / D-15 | **Resuelta → R-03** | El reembolso enlazado entra en una cuenta de la misma moneda que el gasto original. | F-06, V-09, CA-MOV-04-6 |
| DP-04 | D-03 / D-06 | **Resuelta → R-04** | Porcentajes solo sobre categorías con gasto neto > 0; las demás se listan aparte con nota; el total de la tabla iguala los Gastos del panel. | CA-PAN-03-5 |
| DP-05 | D-07 | **Resuelta → R-05** | Saldo actual = saldo a hoy; un movimiento con fecha futura se etiqueta y cuenta en el saldo desde su fecha. | F-02, CA-CTA-05-6, TX-17 |
| DP-06 | D-07 / D-10 | **Resuelta → R-06** | El saldo inicial aplica desde `opening_date` inclusive; se permiten movimientos con fecha anterior, con aviso. | F-02, V-18, TX-15, CA-CTA-05-7, CA-MOV-01-9, CA-MOV-01-10, CA-MOV-05-3, CA-PAN-02-1, CA-PAN-02-8 |
| DP-07 | D-09 | **Resuelta → R-07** | Nota "Incluye {importe} en cuentas archivadas" en el combinado cuando ese importe ≠ 0. | CA-CTA-03-3, CA-CTA-05-8, TX-16 |
