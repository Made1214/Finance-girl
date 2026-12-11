# Modelo de datos y reglas de cálculo

| | |
|---|---|
| Documento | `docs/DATA-MODEL.md` |
| Dueño | Frente 2: Dominio financiero |
| Estado | Borrador v1 (fase 0, solo documentación) |
| Fecha | 2026-12-10 |
| Decisiones aplicadas | D-01 a D-20 del [registro de decisiones](DECISIONS.md), D-10 ampliada (orden con `id DESC`), D-11 ratificada (buckets + `summarize` + oráculo) y resoluciones R-01 a R-07 (todas vinculantes) |
| Relacionados | [PRODUCT](PRODUCT.md), [ARCHITECTURE](ARCHITECTURE.md), [RELEASE](RELEASE.md), [ROADMAP](ROADMAP.md) |

Este documento es el **contrato de datos y de cálculo** del hito M0. Define qué se guarda, qué se deriva y cómo se calcula cada cifra. Todo lo que aquí aparece como función es una función pura en `src/domain` (D-18): sin React Native, Expo, SQLite ni reloj del sistema.

**Anclas estables** para enlazar desde otros documentos: [#glosario](#glosario), [#dinero](#dinero), [#porcentajes](#porcentajes), [#entidades](#entidades), [#esquema-sqlite](#esquema-sqlite), [#calculos](#calculos), [#filtros](#filtros), [#explicar-cifras](#explicar-cifras), [#validacion](#validacion), [#transferencias](#transferencias), [#tarjeta-de-credito](#tarjeta-de-credito), [#reembolsos](#reembolsos), [#archivado](#archivado), [#fechas](#fechas), [#edicion](#edicion), [#borrado](#borrado), [#multimoneda](#multimoneda), [#ejemplos](#ejemplos), [#csv](#csv), [#calculos-futuros](#calculos-futuros), [#preguntas-abiertas](#preguntas-abiertas), [#discrepancias](#discrepancias).

**Convenciones de este documento**

- Los montos se escriben en **unidades menores** (enteros). Entre paréntesis puede aparecer la lectura decimal, p. ej. `118000` (1.180,00).
- "XXX" es una moneda **ficticia de exponente 2**, solo para ejemplos y pruebas (en la norma ISO 4217, XXX no tiene unidad menor; ver [discrepancias](#discrepancias)). JPY (exponente 0) y KWD (exponente 3) se usan solo donde el ejemplo necesita otro exponente; no implican país de lanzamiento.
- "Nov" significa el período `[2026-11-01, 2026-11-30]`.
- Identificadores de código en inglés; texto en español.

---

<a id="glosario"></a>
## 1. Glosario

| Término | Definición | Código |
|---|---|---|
| Cuenta | Lugar donde vive dinero de una sola moneda: efectivo, cuenta bancaria o tarjeta de crédito. Tiene saldo inicial y fecha de apertura. | `Account` |
| Institución | Entidad financiera (banco, emisor) a la que pueden asociarse cuentas `bank` y `credit_card` (D-14). Opcional. | `Institution` |
| Comercio | Contraparte de un gasto o reembolso (tienda, servicio). Opcional, con nombre normalizado para evitar duplicados (D-13). | `Merchant` |
| Categoría | Clasificación de gastos (`expense`) o de ingresos (`income`); listas separadas (D-13). | `Category` |
| Movimiento | Registro de un hecho monetario con monto positivo y tipo que da el signo (D-04). | `Movement` |
| Ingreso | Movimiento `income`: suma a una cuenta y cuenta como ingreso. | `type: 'income'` |
| Gasto | Movimiento `expense`: resta a una cuenta y cuenta como gasto bruto. | `type: 'expense'` |
| Transferencia | Movimiento `transfer` entre dos cuentas propias de la misma moneda: resta en origen, suma en destino. No es ingreso ni gasto. Incluye el pago de tarjeta (D-05). | `type: 'transfer'` |
| Reembolso | Movimiento `refund`: devolución de un gasto. Suma a una cuenta y reduce el gasto neto; NO es ingreso (D-06). Puede enlazarse a un gasto original. | `type: 'refund'` |
| Saldo | `saldo_inicial + Σ efectos` de los movimientos de la cuenta con fecha ≤ fecha de corte (D-07). Siempre derivado. En tarjetas, negativo = deuda. | `balanceOf` |
| Saldo combinado | Suma de los saldos de todas las cuentas de una misma moneda, incluidas las archivadas (D-07, D-09). Uno por moneda. | `combinedBalanceByCurrency` |
| Gasto bruto | Σ gastos (`expense`) del período. | `grossExpense` |
| Reembolsos | Σ reembolsos (`refund`) del período. | `refunds` |
| Gasto neto | Gasto bruto − reembolsos. Puede ser negativo (D-06). | `netExpense` |
| Flujo neto | Ingresos − gasto neto. Excluye transferencias (D-07). | `netFlow` |
| Variación de saldo | Cambio del saldo de un conjunto de cuentas en un período: flujo neto + transferencias que entran − transferencias que salen del conjunto. Excluye el saldo inicial. | `balanceChange` |
| Período | Intervalo de fechas civiles `[desde, hasta]` inclusivo: mes calendario (por defecto), año o rango personalizado (D-10). | `Period` |
| Fecha civil | Fecha local `YYYY-MM-DD` sin hora ni zona (D-10). | `CivilDate` |
| Unidad menor | Unidad entera más pequeña de una moneda según su exponente ISO 4217 (centavo, fils, yen). | `MinorUnits` |

---

<a id="dinero"></a>
## 2. Valor monetario

### 2.1 Tipo `Money`

```ts
// src/domain/money.ts
export type CurrencyCode = string & { readonly __brand: 'CurrencyCode' }; // ISO 4217 alfabético: /^[A-Z]{3}$/
export type MinorUnits = number; // siempre Number.isSafeInteger(x) === true

export interface Money {
  readonly amountMinor: MinorUnits; // con signo solo en valores derivados (saldos, netos)
  readonly currency: CurrencyCode;
}

export class AmountOverflow extends Error { readonly code = 'AMOUNT_OVERFLOW'; }
export class CurrencyMismatch extends Error { readonly code = 'CURRENCY_MISMATCH'; }

export function addMinor(a: MinorUnits, b: MinorUnits): MinorUnits;   // lanza AmountOverflow
export function addMoney(a: Money, b: Money): Money;                   // lanza CurrencyMismatch / AmountOverflow
export function sumMinor(values: Iterable<MinorUnits>): MinorUnits;   // usa addMinor
```

Reglas (D-01):

- Montos persistidos: enteros en unidades menores. Nunca `float` para montos persistidos ni sumados.
- Un `Money` nunca se suma con otro de distinta moneda: `addMoney` lanza `CurrencyMismatch`.
- En las entidades, el monto se guarda como `amountMinor` positivo y la moneda se toma de la cuenta (ver [entidades](#entidades)).

### 2.2 Exponentes ISO 4217

| Código | Exponente | Ejemplo de lectura |
|---|---|---|
| JPY, KRW, CLP, PYG, ISK | 0 | `1500` → 1.500 |
| USD, EUR, MXN, COP, ARS, PEN, BRL, GBP | 2 | `118000` → 1.180,00 |
| KWD, BHD, JOD, OMR, TND | 3 | `12845` → 12,845 |
| CLF | 4 | unidad de cuenta (no se ofrece en el MVP) |
| XXX, XAU, XDR… | sin unidad menor ("N.A.") | no seleccionables |

**Fuente: tabla embebida y versionada**, no `Intl`.

- `src/domain/currencies.ts` exporta `CURRENCIES: ReadonlyMap<CurrencyCode, { exponent: 0 | 2 | 3 | 4; numeric: string }>` y `ISO4217_TABLE_VERSION` (fecha de la lista oficial ISO 4217 "List One" usada).
- Motivo: los dígitos de `Intl.NumberFormat` vienen de CLDR. CLDR no siempre coincide con ISO (también define dígitos para efectivo) y el soporte de `Intl` en Hermes cambia según la versión y la plataforma. El exponente determina el significado del entero guardado, así que no puede depender del motor.
- `Intl` se usa solo para presentar: separadores, símbolo y orden. Se fuerza `minimumFractionDigits = maximumFractionDigits = exponent` de la tabla.
- Solo se pueden elegir para una cuenta las monedas de la tabla con exponente 0, 2 o 3. Las pruebas inyectan una tabla de prueba que incluye `XXX` con exponente 2.
- Actualizar la tabla es un cambio de código, con prueba. Cambiar el exponente de una moneda que ya tiene datos requiere una migración explícita (ver [preguntas abiertas](#preguntas-abiertas)).

### 2.3 Límites y desbordamiento (D-02)

| Valor | Rango permitido |
|---|---|
| `Movement.amountMinor` | `1 ≤ x ≤ 999_999_999_999` |
| `Account.openingBalanceMinor` | `-999_999_999_999 ≤ x ≤ 999_999_999_999` |
| `Account.creditLimitMinor` | `null` o `1 ≤ x ≤ 999_999_999_999` |
| Toda suma o diferencia intermedia | `|x| ≤ Number.MAX_SAFE_INTEGER = 9_007_199_254_740_991` |

- Toda suma pasa por `addMinor`. Si el resultado no es un entero seguro, la función lanza `AmountOverflow` y nunca devuelve un resultado. La comprobación `Number.isSafeInteger(a + b)` es correcta si `a` y `b` son seguros: una suma exacta ≥ 2^53 se redondea a un valor ≥ 2^53, que no es seguro.
- Margen: `floor(MAX_SAFE / 999_999_999_999) = 9007`. Con montos máximos, el desbordamiento aparece al acumular el sumando número 9008 (ver EJ-08).
- Si la capa de datos agrega en SQL (`SUM`), debe comprobar `Number.isSafeInteger` al leer el resultado y lanzar `AmountOverflow` si no lo es. Un valor > 2^53 leído como `number` deja de ser seguro, así que se detecta.
- En la UI, `AmountOverflow` se muestra como un error explícito ("cifra fuera de rango"), nunca como un número.

### 2.4 Parseo de la entrada (D-03)

```ts
export interface NumberLocale { readonly decimal: string; readonly group: string } // de la configuración regional del dispositivo
export type ParseAmountError = 'EMPTY' | 'INVALID_FORMAT' | 'TOO_MANY_DECIMALS' | 'AMOUNT_OUT_OF_RANGE';
export function parseAmountInput(text: string, currency: CurrencyCode, locale: NumberLocale):
  { ok: true; value: MinorUnits } | { ok: false; error: ParseAmountError };
export function parseOpeningBalanceInput(text: string, currency: CurrencyCode, locale: NumberLocale, mode: 'balance' | 'debt'):
  { ok: true; value: MinorUnits } | { ok: false; error: ParseAmountError };
```

Algoritmo de `parseAmountInput`, aplicado en este orden:

1. `trim`. Si la cadena queda vacía → `EMPTY`.
2. Solo se admiten los dígitos ASCII `0-9`, el separador decimal del locale y el separador de miles del locale. Cualquier otro carácter → `INVALID_FORMAT`: signo `-` o `+`, espacios internos, `e`, símbolo de moneda.
3. Como máximo un separador decimal; si hay más → `INVALID_FORMAT`.
4. Separadores de miles: solo en la parte entera. El primer grupo tiene de 1 a 3 dígitos y los siguientes exactamente 3. Si no se cumple → `INVALID_FORMAT`. Después se eliminan.
5. Si el exponente es 0 y aparece el separador decimal (aunque no lleve dígitos detrás) → `TOO_MANY_DECIMALS`.
6. Si la cantidad de decimales es mayor que el exponente → `TOO_MANY_DECIMALS`. **No se redondea**, ni siquiera cuando los decimales sobrantes son ceros.
7. Se admite una parte entera vacía (`,5`) o una parte decimal vacía (`12,`), pero no ambas a la vez.
8. El valor se construye **por cadenas**: `entero + decimales.padEnd(exponente, '0')`, sin ceros a la izquierda. Si tiene más de 12 dígitos → `AMOUNT_OUT_OF_RANGE`. Después se aplica `Number(...)` y se verifica `1 ≤ x ≤ 999_999_999_999`; si no se cumple → `AMOUNT_OUT_OF_RANGE`.

Ejemplos con XXX (exponente 2) y locale `es` (decimal `,`, miles `.`). Más casos en EJ-06 a EJ-09.

| Entrada | Resultado | | Entrada | Resultado |
|---|---|---|---|---|
| `12,30` | `1230` | | `12,345` | `TOO_MANY_DECIMALS` |
| `12,3` | `1230` | | `12,300` | `TOO_MANY_DECIMALS` |
| `12,` | `1200` | | `1.23,45` | `INVALID_FORMAT` |
| `,5` | `50` | | `-5` | `INVALID_FORMAT` |
| `1.234,56` | `123456` | | `1e3` | `INVALID_FORMAT` |
| `0,01` | `1` | | `0,00` | `AMOUNT_OUT_OF_RANGE` |
| `9.999.999.999,99` | `999999999999` | | `10.000.000.000,00` | `AMOUNT_OUT_OF_RANGE` |

`parseOpeningBalanceInput` sigue las mismas reglas, pero admite `0`. En `mode: 'balance'` admite además un `-` inicial. En `mode: 'debt'` (tarjeta de crédito, D-05) el usuario escribe la deuda como número positivo y la función devuelve `-deuda`.

Advertencia: con locale `es`, `12.345` se lee como 12.345,00 (`1234500`) porque `.` es el separador de miles. La UI debería usar un teclado decimal y mostrar una vista previa con formato.

### 2.5 Presentación

`formatMoney(money, locale)` construye la cadena decimal con aritmética de enteros y cadenas (parte entera y parte decimal según el exponente). `Intl.NumberFormat#formatToParts` solo aporta los separadores, el símbolo y el orden. No se divide por `10^e` en coma flotante: con sumas de hasta 16 dígitos, la división pierde exactitud.

Hay un formato canónico sin locale para el CSV: punto decimal, sin separador de miles y exactamente `exponente` decimales. Ejemplos: `1180.00`, `-1000.00`, `0.05`, `98500` (JPY), `12.845` (KWD).

### 2.6 Redondeo de valores derivados (D-03)

- Los montos almacenados **nunca** se redondean.
- Los valores derivados, como promedios o proyecciones, se redondean **solo para mostrar**, a la unidad menor, con "half away from zero" (la mitad se aleja del cero).

```ts
// n, d enteros seguros, d ≠ 0. Exacto: el operador % de JS es exacto con enteros seguros.
export function divRoundHalfAwayFromZero(n: MinorUnits, d: number): MinorUnits {
  const r = n % d;
  let q = (n - r) / d;
  if (2 * Math.abs(r) >= Math.abs(d)) q += Math.sign(n) * Math.sign(d);
  return q;
}
```

Ejemplos: promedio de 1000 y 1001 = 1000,5 → `1001`. Promedio de −1000 y −1001 → `-1001`. Promedio de 1000, 1000 y 1001 = 1000,33 → `1000`.

<a id="porcentajes"></a>
### 2.7 Porcentajes por el método del mayor resto (D-03)

Los porcentajes de un reparto se expresan en **décimas de punto porcentual** (`permille`, entero; `1000` = 100,0 %).

```ts
export interface ShareInput<K extends string> { readonly key: K; readonly sortName: string; readonly amountMinor: MinorUnits } // amountMinor > 0
export function largestRemainderPermille<K extends string>(items: readonly ShareInput<K>[]): ReadonlyMap<K, number>;
```

1. `base = Σ amountMinor`. Todas las partidas deben ser mayores que 0; si `base = 0`, el resultado es un mapa vacío.
2. Para cada partida: `piso = floor(amount × 1000 / base)` y `resto = (amount × 1000) mod base`. Se usa `BigInt`, porque `amount × 1000` puede superar 2^53.
3. `faltan = 1000 − Σ piso`. Esas unidades se reparten, una por partida, entre las partidas ordenadas por: `resto` descendente, luego `amount` descendente, luego `sortName` ascendente (normalizado) y por último `key` ascendente. El orden es determinista.

**Ejemplo** (EJ-15a): tres categorías con montos 3335, 3335 y 3330 (base 10000).

| Categoría | Exacto | Redondeo ingenuo | Piso | Resto | Mayor resto |
|---|---|---|---|---|---|
| Comida | 33,35 % | 33,4 % | 333 | 5000 | **334** → 33,4 % |
| Ocio | 33,35 % | 33,4 % | 333 | 5000 | 333 → 33,3 % |
| Transporte | 33,30 % | 33,3 % | 333 | 0 | 333 → 33,3 % |
| **Total** | 100 % | **100,1 %** ✗ | 999 | | **1000 = 100,0 %** ✓ |

Falta 1 unidad. Comida y Ocio empatan en resto y en monto; por nombre, "comida" < "ocio", así que la unidad va a Comida.

---

<a id="entidades"></a>
## 3. Entidades

### 3.1 Identificadores: UUID v4

**Decisión:** todos los IDs son UUID v4 en minúsculas, guardados como `TEXT` de 36 caracteres (`xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`). Se generan en el dispositivo y fuera del dominio: `src/domain` recibe un `IdGenerator` inyectado. La implementación concreta, p. ej. `expo-crypto.randomUUID()`, la elige Arquitectura.

Por qué UUID v4 y no ULID:

- Postgres y Supabase (M4) tienen el tipo nativo `uuid`; la sincronización no necesita conversión.
- Sobreviven sin cambios a la exportación y la reimportación (D-17): la reimportación hace un *upsert* por ID.
- No revelan el instante de creación. ULID codifica la hora en el ID y la exporta en cada CSV.
- La ventaja de ULID (orden por tiempo y localidad de índice) no se necesita: el orden se toma de `occurred_on` y `created_at` (D-10), y el volumen es pequeño.

Las categorías predefinidas usan **UUID fijos** (§3.6), iguales en todas las instalaciones. Así, exportar, importar y sincronizar emparejan las semillas por ID sin heurísticas. Las categorías que crea el usuario reciben UUID aleatorios. Si un ID no existe al importar, se empareja por `(kind, normalizedName)`.

### 3.2 Tipos TypeScript

```ts
// src/domain/types.ts
type Brand<T, B extends string> = T & { readonly __brand: B };
export type CivilDate    = Brand<string, 'CivilDate'>;    // 'YYYY-MM-DD', fecha válida del calendario gregoriano
export type YearMonth    = Brand<string, 'YearMonth'>;    // 'YYYY-MM'
export type UtcTimestamp = Brand<string, 'UtcTimestamp'>; // 'YYYY-MM-DDTHH:mm:ss.sssZ' (Date#toISOString)
export type InstitutionId = Brand<string, 'InstitutionId'>;
export type AccountId     = Brand<string, 'AccountId'>;
export type CategoryId    = Brand<string, 'CategoryId'>;
export type MerchantId    = Brand<string, 'MerchantId'>;
export type MovementId    = Brand<string, 'MovementId'>;

interface Audited { readonly createdAt: UtcTimestamp; readonly updatedAt: UtcTimestamp }

export interface Institution extends Audited {
  readonly id: InstitutionId;
  readonly name: string;            // 1..60, sin espacios al inicio ni al final, espacios internos colapsados
  readonly normalizedName: string;  // normalizeName(name); único
}

export type AccountKind = 'cash' | 'bank' | 'credit_card';
export interface Account extends Audited {
  readonly id: AccountId;
  readonly name: string;                         // 1..60
  readonly kind: AccountKind;
  readonly currency: CurrencyCode;               // inmutable si la cuenta tiene movimientos (D-15)
  readonly openingBalanceMinor: MinorUnits;      // |x| ≤ 999_999_999_999; en credit_card, negativo = deuda (D-05)
  readonly openingDate: CivilDate;               // el saldo inicial cuenta desde este día, inclusive (R-06)
  readonly institutionId: InstitutionId | null;  // siempre null si kind = 'cash' (D-14)
  readonly creditLimitMinor: MinorUnits | null;  // solo credit_card; informativo (D-05)
  readonly archivedAt: UtcTimestamp | null;      // D-09
}

export type CategoryKind = 'expense' | 'income';
export interface Category extends Audited {
  readonly id: CategoryId;
  readonly kind: CategoryKind;
  readonly name: string;            // 1..40
  readonly normalizedName: string;  // único por kind
  readonly sortOrder: number;       // entero, orden en los selectores
  readonly archivedAt: UtcTimestamp | null;
}

export interface Merchant extends Audited {
  readonly id: MerchantId;
  readonly name: string;            // 1..60, forma visible
  readonly normalizedName: string;  // único
}

export type MovementType = 'income' | 'expense' | 'refund' | 'transfer';
interface MovementBase extends Audited {
  readonly id: MovementId;
  readonly amountMinor: MinorUnits;   // 1..999_999_999_999, siempre positivo (D-04)
  readonly currency: CurrencyCode;    // copia de la moneda de accountId (y de counterAccountId); ver nota
  readonly accountId: AccountId;      // transfer: cuenta ORIGEN
  readonly occurredOn: CivilDate;     // D-10
  readonly note: string | null;       // 1..500 o null
}
export type Movement =
  | (MovementBase & { readonly type: 'income';   readonly categoryId: CategoryId | null; readonly merchantId: null;               readonly counterAccountId: null;      readonly refundOfId: null })
  | (MovementBase & { readonly type: 'expense';  readonly categoryId: CategoryId;        readonly merchantId: MerchantId | null; readonly counterAccountId: null;      readonly refundOfId: null })
  | (MovementBase & { readonly type: 'refund';   readonly categoryId: CategoryId;        readonly merchantId: MerchantId | null; readonly counterAccountId: null;      readonly refundOfId: MovementId | null })
  | (MovementBase & { readonly type: 'transfer'; readonly categoryId: null;              readonly merchantId: null;               readonly counterAccountId: AccountId; readonly refundOfId: null });
```

Los campos opcionales se modelan como `| null`, no con `?`. Así coinciden con `NULL` en SQL y evitan la ambigüedad de `undefined` con `exactOptionalPropertyTypes`.

**Nota sobre `Movement.currency`.** Es una copia desnormalizada de la moneda de la cuenta. Es segura porque esa moneda es inmutable cuando hay movimientos (D-15), y la integridad se protege con un trigger. Permite agrupar por moneda sin unir tablas, hace que cada fila del CSV se entienda sola y simplifica la sincronización en M4.

### 3.3 Invariantes

| ID | Invariante | Dónde se aplica |
|---|---|---|
| INV-01 | `1 ≤ amountMinor ≤ 999_999_999_999` | dominio + CHECK |
| INV-02 | `type = 'transfer'` ⇔ `counterAccountId ≠ null`; `counterAccountId ≠ accountId` | dominio + CHECK |
| INV-03 | `currency = account.currency`; en una transferencia también `= counterAccount.currency` (D-04, MVP) | dominio + trigger |
| INV-04 | `expense` y `refund` tienen categoría de `kind = 'expense'`; `income` tiene categoría `income` o `null`; `transfer` no tiene categoría (D-13) | dominio + CHECK + trigger |
| INV-05 | `merchantId` solo en `expense` o `refund` | dominio + CHECK |
| INV-06 | `refundOfId` solo en `refund`; apunta a un `expense` de la **misma moneda** (R-03; la cuenta puede ser otra de esa moneda) con `occurredOn ≤ refund.occurredOn`. Todo reembolso, enlazado o no, lleva categoría de gasto (R-02) | dominio + trigger (salvo la fecha) |
| INV-07 | Para cada gasto `g`: `Σ refund.amountMinor (refundOfId = g.id) ≤ g.amountMinor` (D-06) | dominio + trigger |
| INV-08 | Un `occurredOn` anterior a `openingDate` (de la cuenta de origen o de destino) **se permite con aviso** `BEFORE_OPENING_DATE` (R-06). No es un error | dominio (advertencia) |
| INV-09 | `account.kind = 'cash'` ⇒ `institutionId = null`; `kind ≠ 'credit_card'` ⇒ `creditLimitMinor = null` | dominio + CHECK |
| INV-10 | No se elimina una cuenta con movimientos (como origen o destino) (D-09) | dominio + FK RESTRICT |
| INV-11 | `account.currency` no cambia si la cuenta tiene movimientos (D-15) | dominio + trigger |
| INV-12 | Saldos, totales y rankings **no se persisten** como verdad. Si hay caché, se invalida con cualquier escritura y debe ser igual al cálculo puro (D-12) | arquitectura + pruebas de contrato |
| INV-13 | `normalizedName` es único: en comercios e instituciones a nivel global; en categorías, por `kind` | dominio (al crear o renombrar) + `validateStore` tras sincronizar (C-21). **Sin UNIQUE en SQL**, porque dos dispositivos pueden crear el mismo nombre con distinto UUID |

### 3.4 Normalización de nombres (D-13)

```ts
export function cleanName(s: string): string;      // trim + colapsa espacios en blanco Unicode → forma visible guardada
export function normalizeName(s: string): string;  // cleanName → NFD → quita marcas diacríticas (\p{M}) → toLowerCase() → NFC
```

Ejemplo: `"  Café   Ñandú  "` → `name = "Café Ñandú"` y `normalizedName = "cafe nandu"`. Se usa `toLowerCase()` sin locale para que el resultado sea el mismo en cualquier dispositivo; p. ej., evita el caso de la i turca. Quitar las marcas diacríticas también iguala ñ con n (ver [preguntas abiertas](#preguntas-abiertas)). La misma `normalizeName` sirve para buscar texto (§5.2).

### 3.5 Diagrama entidad-relación

```mermaid
erDiagram
    INSTITUTION ||--o{ ACCOUNT : "agrupa (bank, credit_card)"
    ACCOUNT ||--o{ MOVEMENT : "account_id (origen)"
    ACCOUNT ||--o{ MOVEMENT : "counter_account_id (destino, solo transfer)"
    CATEGORY ||--o{ MOVEMENT : "category_id"
    MERCHANT ||--o{ MOVEMENT : "merchant_id (expense, refund)"
    MOVEMENT ||--o{ MOVEMENT : "refund_of_id (refund → expense)"

    INSTITUTION {
        text id PK
        text name
        text normalized_name UK
    }
    ACCOUNT {
        text id PK
        text name
        text kind "cash | bank | credit_card"
        text currency "ISO 4217"
        integer opening_balance_minor
        text opening_date "YYYY-MM-DD"
        text institution_id FK "null si cash"
        integer credit_limit_minor "solo credit_card"
        text archived_at "UTC o null"
    }
    CATEGORY {
        text id PK
        text kind "expense | income"
        text name
        text normalized_name "UK con kind"
        integer sort_order
        text archived_at
    }
    MERCHANT {
        text id PK
        text name
        text normalized_name UK
    }
    MOVEMENT {
        text id PK
        text type "income | expense | refund | transfer"
        integer amount_minor "1..999999999999"
        text currency
        text account_id FK
        text counter_account_id FK
        text category_id FK
        text merchant_id FK
        text refund_of_id FK
        text occurred_on "YYYY-MM-DD"
        text note
        text created_at "UTC"
        text updated_at "UTC"
    }
```

### 3.6 Categorías iniciales (semilla v1)

Lista definitiva, alineada con la propuesta de Producto ([PRODUCT, MOV-07](PRODUCT.md)).

- Se insertan en la migración 1 con estos UUID fijos, versión fija `created_at = updated_at = 2000-01-01T00:00:00.000Z`, `updated_by = 00000000-0000-4000-8000-000000000000` (C-24) y `sort_order` según la tabla.
- Se pueden renombrar y archivar como cualquier otra categoría; el ID no cambia.
- Los nombres están en español. Si en el futuro hay otros idiomas, se traducirá solo el nombre visible de las semillas que el usuario no haya renombrado (ver [preguntas abiertas](#preguntas-abiertas)).

| kind | sort_order | name | id |
|---|---|---|---|
| expense | 10 | Comida | `d408ccaa-2e2c-40bb-8d69-e7a9e438a83c` |
| expense | 20 | Supermercado | `47e34339-857c-48bc-88ae-8d8e0c190332` |
| expense | 30 | Transporte | `942453c0-5f98-4198-b55e-8c604fac5c71` |
| expense | 40 | Vivienda | `5bb30053-10a2-4f3a-b588-b8d8823dd38f` |
| expense | 50 | Servicios | `79b8cb82-e33b-4617-ba26-9b62ad45448b` |
| expense | 60 | Salud | `7a77e5c6-053f-45a2-8ea8-4c71d603ad6b` |
| expense | 70 | Educación | `8cb9fc53-752d-4c4a-8220-03bc5cb0e567` |
| expense | 80 | Ocio | `a2070105-7ad7-4683-87c5-9e1eac24b3b2` |
| expense | 90 | Compras | `3870911b-6375-4ffb-a359-c5d132c74e83` |
| expense | 100 | Cuidado personal | `e83a898f-dc6b-4e2c-a3e2-6e991bdd3717` |
| expense | 110 | Regalos | `5f75a716-938a-4157-845f-e2918dcc258c` |
| expense | 999 | Otros gastos | `c9a6aa53-3c43-4f36-8df0-6f7598cd6bdd` |
| income | 10 | Salario | `1368fd75-ef3f-40ea-a167-cb0b24592dc2` |
| income | 20 | Trabajo independiente | `0a8935c5-690e-48bd-a846-fd7f96cfe488` |
| income | 30 | Ventas | `a962f99d-5301-428c-9e15-1dbbd38dd280` |
| income | 40 | Intereses | `4efdf8d6-55e0-49cb-8731-ad19d33c7ef7` |
| income | 50 | Regalos recibidos | `fd209bd3-6c2c-41ea-861b-35eae3b3debc` |
| income | 999 | Otros ingresos | `ee478d60-593a-4d7e-aedb-a6521fccf47c` |

En los ejemplos (§7) aparecen nombres como "Sueldo", "Ropa" u "Hogar". Son categorías creadas para la prueba, no semillas.

---

<a id="esquema-sqlite"></a>
## 4. Esquema SQLite v1

El frente de Arquitectura define el mecanismo de migración: transacción, orden y pruebas. Este frente define el **contenido del esquema v1**.

- La migración 1 ejecuta el bloque siguiente completo dentro de una transacción y termina con `PRAGMA user_version = 1` (D-16).
- `PRAGMA foreign_keys = ON` no se guarda en el archivo: hay que activarlo en **cada** conexión.
- Las tablas son `STRICT` (SQLite ≥ 3.37). Arquitectura debe confirmar la versión de SQLite que incluye `expo-sqlite`.
- Los triggers son **defensa en profundidad**. La validación primaria y los mensajes al usuario salen de `validateMovement` (§5.6).
- La migración 1 inserta además las 18 categorías semilla de §3.6, con sus UUID fijos.
- El esquema se probó con SQLite 3.54: creación, cálculo de EJ-01, rechazo de filas inválidas, triggers y uso de índices.

```sql
CREATE TABLE institutions (
  id               TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND id = lower(id)),
  name             TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60 AND name = trim(name)),
  normalized_name  TEXT    NOT NULL,            -- único por regla de dominio, no por SQL (C-21)
  created_at       TEXT    NOT NULL CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  updated_at       TEXT    NOT NULL CHECK (updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z')
) STRICT;

CREATE TABLE accounts (
  id                     TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND id = lower(id)),
  name                   TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60 AND name = trim(name)),
  kind                   TEXT    NOT NULL CHECK (kind IN ('cash', 'bank', 'credit_card')),
  currency               TEXT    NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  opening_balance_minor  INTEGER NOT NULL CHECK (opening_balance_minor BETWEEN -999999999999 AND 999999999999),
  opening_date           TEXT    NOT NULL CHECK (date(opening_date) IS opening_date),
  institution_id         TEXT    REFERENCES institutions(id) ON DELETE RESTRICT,
  credit_limit_minor     INTEGER CHECK (credit_limit_minor BETWEEN 1 AND 999999999999),
  archived_at            TEXT    CHECK (archived_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  created_at             TEXT    NOT NULL CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  updated_at             TEXT    NOT NULL CHECK (updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  CHECK (kind <> 'cash' OR institution_id IS NULL),
  CHECK (kind = 'credit_card' OR credit_limit_minor IS NULL)
) STRICT;

CREATE TABLE categories (
  id               TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND id = lower(id)),
  kind             TEXT    NOT NULL CHECK (kind IN ('expense', 'income')),
  name             TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 40 AND name = trim(name)),
  normalized_name  TEXT    NOT NULL,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  archived_at      TEXT    CHECK (archived_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  created_at       TEXT    NOT NULL CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  updated_at       TEXT    NOT NULL CHECK (updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  -- (kind, normalized_name) único por regla de dominio, no por SQL (C-21)
) STRICT;

CREATE TABLE merchants (
  id               TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND id = lower(id)),
  name             TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60 AND name = trim(name)),
  normalized_name  TEXT    NOT NULL,            -- único por regla de dominio, no por SQL (C-21)
  created_at       TEXT    NOT NULL CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  updated_at       TEXT    NOT NULL CHECK (updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z')
) STRICT;

CREATE TABLE movements (
  id                  TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36 AND id = lower(id)),
  type                TEXT    NOT NULL CHECK (type IN ('income', 'expense', 'refund', 'transfer')),
  amount_minor        INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 999999999999),
  currency            TEXT    NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  account_id          TEXT    NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  counter_account_id  TEXT    REFERENCES accounts(id) ON DELETE RESTRICT,
  category_id         TEXT    REFERENCES categories(id) ON DELETE RESTRICT,
  merchant_id         TEXT    REFERENCES merchants(id) ON DELETE RESTRICT,
  refund_of_id        TEXT    REFERENCES movements(id) ON DELETE SET NULL,
  occurred_on         TEXT    NOT NULL CHECK (date(occurred_on) IS occurred_on),
  note                TEXT    CHECK (length(note) BETWEEN 1 AND 500),
  created_at          TEXT    NOT NULL CHECK (created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  updated_at          TEXT    NOT NULL CHECK (updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  CHECK ((type = 'transfer') = (counter_account_id IS NOT NULL)),
  CHECK (counter_account_id IS NULL OR counter_account_id <> account_id),
  CHECK (type <> 'transfer' OR (category_id IS NULL AND merchant_id IS NULL)),
  CHECK (type NOT IN ('expense', 'refund') OR category_id IS NOT NULL),
  CHECK (type IN ('expense', 'refund') OR merchant_id IS NULL),
  CHECK (type = 'refund' OR refund_of_id IS NULL),
  CHECK (refund_of_id IS NULL OR refund_of_id <> id)
) STRICT;

-- Índices para los filtros (D-11) y para el orden (D-10 ampliada): ORDER BY occurred_on DESC, created_at DESC, id DESC.
-- SQLite recorre el índice al revés para el orden DESC. La paginación usa keyset:
--   WHERE (occurred_on, created_at, id) < (:on, :at, :id) ORDER BY occurred_on DESC, created_at DESC, id DESC LIMIT :n
CREATE INDEX idx_movements_occurred   ON movements (occurred_on, created_at, id);
CREATE INDEX idx_movements_account    ON movements (account_id, occurred_on);
CREATE INDEX idx_movements_counter    ON movements (counter_account_id, occurred_on) WHERE counter_account_id IS NOT NULL;
CREATE INDEX idx_movements_category   ON movements (category_id, occurred_on) WHERE category_id IS NOT NULL;
CREATE INDEX idx_movements_merchant   ON movements (merchant_id, occurred_on) WHERE merchant_id IS NOT NULL;
CREATE INDEX idx_movements_refund_of  ON movements (refund_of_id) WHERE refund_of_id IS NOT NULL;
CREATE INDEX idx_accounts_institution ON accounts (institution_id) WHERE institution_id IS NOT NULL;

-- Defensa en profundidad
CREATE TRIGGER trg_movements_currency_ins BEFORE INSERT ON movements
WHEN NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.account_id)
  OR (NEW.counter_account_id IS NOT NULL AND NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.counter_account_id))
BEGIN SELECT RAISE(ABORT, 'CURRENCY_MISMATCH'); END;

CREATE TRIGGER trg_movements_currency_upd BEFORE UPDATE OF currency, account_id, counter_account_id ON movements
WHEN NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.account_id)
  OR (NEW.counter_account_id IS NOT NULL AND NEW.currency IS NOT (SELECT currency FROM accounts WHERE id = NEW.counter_account_id))
BEGIN SELECT RAISE(ABORT, 'CURRENCY_MISMATCH'); END;

CREATE TRIGGER trg_accounts_currency_locked BEFORE UPDATE OF currency ON accounts
WHEN NEW.currency IS NOT OLD.currency
  AND EXISTS (SELECT 1 FROM movements WHERE account_id = OLD.id OR counter_account_id = OLD.id)
BEGIN SELECT RAISE(ABORT, 'CURRENCY_LOCKED'); END;

CREATE TRIGGER trg_movements_category_kind_ins BEFORE INSERT ON movements
WHEN NEW.category_id IS NOT NULL
  AND (SELECT kind FROM categories WHERE id = NEW.category_id) IS NOT (CASE NEW.type WHEN 'income' THEN 'income' ELSE 'expense' END)
BEGIN SELECT RAISE(ABORT, 'CATEGORY_KIND_MISMATCH'); END;

CREATE TRIGGER trg_movements_category_kind_upd BEFORE UPDATE OF type, category_id ON movements
WHEN NEW.category_id IS NOT NULL
  AND (SELECT kind FROM categories WHERE id = NEW.category_id) IS NOT (CASE NEW.type WHEN 'income' THEN 'income' ELSE 'expense' END)
BEGIN SELECT RAISE(ABORT, 'CATEGORY_KIND_MISMATCH'); END;

CREATE TRIGGER trg_refund_target_ins BEFORE INSERT ON movements
WHEN NEW.refund_of_id IS NOT NULL AND (
     (SELECT type FROM movements WHERE id = NEW.refund_of_id) IS NOT 'expense'
  OR (SELECT currency FROM movements WHERE id = NEW.refund_of_id) IS NOT NEW.currency
  OR NEW.amount_minor > (SELECT amount_minor FROM movements WHERE id = NEW.refund_of_id)
       - (SELECT COALESCE(SUM(amount_minor), 0) FROM movements WHERE refund_of_id = NEW.refund_of_id))
BEGIN SELECT RAISE(ABORT, 'REFUND_INVALID'); END;

CREATE TRIGGER trg_refund_target_upd BEFORE UPDATE OF refund_of_id, amount_minor, currency ON movements
WHEN NEW.refund_of_id IS NOT NULL AND (
     (SELECT type FROM movements WHERE id = NEW.refund_of_id) IS NOT 'expense'
  OR (SELECT currency FROM movements WHERE id = NEW.refund_of_id) IS NOT NEW.currency
  OR NEW.amount_minor > (SELECT amount_minor FROM movements WHERE id = NEW.refund_of_id)
       - (SELECT COALESCE(SUM(amount_minor), 0) FROM movements WHERE refund_of_id = NEW.refund_of_id AND id <> NEW.id))
BEGIN SELECT RAISE(ABORT, 'REFUND_INVALID'); END;

CREATE TRIGGER trg_expense_refunded_upd BEFORE UPDATE OF type, amount_minor, currency ON movements
WHEN EXISTS (SELECT 1 FROM movements WHERE refund_of_id = OLD.id) AND (
     NEW.type IS NOT 'expense'
  OR NEW.currency IS NOT OLD.currency
  OR NEW.amount_minor < (SELECT SUM(amount_minor) FROM movements WHERE refund_of_id = OLD.id))
BEGIN SELECT RAISE(ABORT, 'EXPENSE_HAS_REFUNDS'); END;

PRAGMA user_version = 1;
```

Notas:

- `date(x) IS x` rechaza fechas inexistentes y formatos no canónicos: `date('2026-02-30')` devuelve `2026-03-02` y `date('2026-13-01')` devuelve `NULL`. Se usa `IS` y no `=` porque una comparación con `NULL` pasaría el CHECK.
- `ON DELETE SET NULL` en `refund_of_id` es solo una red de seguridad. El borrado normal (§6.7) desenlaza explícitamente en la misma transacción para actualizar `updated_at`, que la sincronización de M4 necesita.
- La búsqueda por texto (§5.2) se hace en memoria sobre el resultado ya filtrado por período e índices. No hay FTS en v1.
- Fusionar comercios (MOV-08) se hace en una sola transacción: `UPDATE movements SET merchant_id = :destino, updated_at = :ahora WHERE merchant_id = :origen; DELETE FROM merchants WHERE id = :origen;`.

---

<a id="calculos"></a>
## 5. Reglas de cálculo (funciones puras)

### 5.1 Principios

- Determinismo: misma entrada, misma salida. Las funciones no leen el reloj: reciben `today`/`asOf` como parámetro.
- Toda suma usa `addMinor` (lanza `AmountOverflow`). Nunca se mezclan monedas: cada resultado agregado es una lista ordenada por código de moneda.
- **Una sola suma (D-11, ratificada).** El SQL puede filtrar y pre-agregar en *buckets* (§5.3). El dominio los combina siempre con la **misma** función `summarize`, que es también la que calcula el encabezado y la suma de la lista del historial. Además existe una función **oráculo** pura que trabaja sobre los movimientos sin agregar; las pruebas verifican que `summarize(buckets del SQL)` y el oráculo dan exactamente lo mismo.
- **Orden canónico de movimientos (D-10 ampliada):** `occurredOn` DESC, luego `createdAt` DESC, luego `id` DESC. El `id` es el desempate determinista que necesita la paginación por cursor. Lo comparten el historial, `applyFilter` y el SQL (`compareMovements(a, b)` en el dominio).

```ts
export interface DomainContext {
  readonly accountsById: ReadonlyMap<AccountId, Account>;
  readonly categoriesById: ReadonlyMap<CategoryId, Category>;
  readonly merchantsById: ReadonlyMap<MerchantId, Merchant>;
}
export type Period =
  | { readonly kind: 'month'; readonly month: YearMonth }
  | { readonly kind: 'year'; readonly year: number }
  | { readonly kind: 'custom'; readonly from: CivilDate; readonly to: CivilDate }; // from ≤ to
export function periodRange(p: Period): { from: CivilDate; to: CivilDate }; // month: día 01 al último día real (2028-02 → 29)
```

<a id="filtros"></a>
### 5.2 `MovementFilter` (D-11)

```ts
export type TransferScope = 'incoming' | 'outgoing' | 'internal';
export interface MovementFilter {
  readonly dateFrom: CivilDate | null;                    // inclusivo; null = sin límite inferior
  readonly dateTo: CivilDate | null;                      // inclusivo; null = sin límite superior
  readonly accountIds: readonly AccountId[] | null;       // conjunto S
  readonly transferScope: TransferScope | null;           // requiere accountIds y types = ['transfer']
  readonly categoryIds: readonly (CategoryId | null)[] | null; // null dentro de la lista = "sin categoría"
  readonly merchantIds: readonly (MerchantId | null)[] | null; // null dentro de la lista = "sin comercio"
  readonly types: readonly MovementType[] | null;
  readonly currencies: readonly CurrencyCode[] | null;
  readonly text: string | null;
}
export const NO_FILTER: MovementFilter; // todos los campos en null
export function withPeriod(f: MovementFilter, p: Period): MovementFilter;
export function matchesFilter(m: Movement, f: MovementFilter, ctx: DomainContext): boolean;
export function applyFilter(ms: readonly Movement[], f: MovementFilter, ctx: DomainContext): readonly Movement[]; // en orden canónico (DESC)
```

Semántica general:

- Las dimensiones se combinan con **Y**; los valores dentro de una misma dimensión, con **O**.
- `null` = sin restricción. Una lista vacía es inválida: `validateFilter` la rechaza para evitar filtros que no devuelven nada en silencio.
- Las **cuentas archivadas no se excluyen nunca** de los filtros (D-09). En el selector de cuentas del filtro aparecen en una sección "Archivadas".

| Dimensión | Regla de coincidencia |
|---|---|
| Período | `dateFrom ≤ occurredOn ≤ dateTo`, comparando las fechas civiles como texto (D-10). |
| Cuentas `S` | `accountId ∈ S` **o** `counterAccountId ∈ S`. Una transferencia coincide si cualquiera de sus dos lados está en `S`. |
| `transferScope` | Solo transferencias. `incoming`: destino ∈ S y origen ∉ S. `outgoing`: origen ∈ S y destino ∉ S. `internal`: ambos ∈ S. |
| Categorías | `categoryId` ∈ lista; `null` en la lista coincide con un ingreso sin categoría. **Las transferencias nunca coinciden**, porque no aplica la categoría. Los reembolsos coinciden por **su propia** categoría (heredada o editada). |
| Comercios | `merchantId` ∈ lista; `null` coincide con un gasto o reembolso sin comercio. Ingresos y transferencias nunca coinciden. Incluye los reembolsos del comercio. |
| Tipos | `type` ∈ lista. |
| Monedas | `currency` ∈ lista. |
| Texto | `normalizeName(text)` es subcadena de `normalizeName(note)`, del `normalizedName` del comercio o del de la categoría. |

**Transferencias con filtro de cuentas.** Una transferencia que coincide aparece en la lista, pero **nunca** suma a ingresos, gastos ni flujo neto (D-07). Su efecto se ve en `transfersIn`, `transfersOut` y `balanceChange`. Una transferencia interna, con ambos lados en `S`, tiene efecto 0 en `S`.

**Efecto con signo de un movimiento (`signedAmount`)**, que es la base de la suma de cualquier lista del historial:

```ts
export function signedAmount(m: Movement, accountIds: readonly AccountId[] | null): MinorUnits;
// income: +amount; expense: −amount; refund: +amount;
// transfer: sin accountIds → 0; con S → (destino∈S ? +amount : 0) + (origen∈S ? −amount : 0)
export function listTotal(ms: readonly Movement[], f: MovementFilter, ctx: DomainContext): readonly Money[]; // Σ signedAmount(m, f.accountIds) por moneda
```

Identidad: `listTotal` = `balanceChange` si hay `accountIds`; si no, `netFlow`, ambos de `summarize` aplicado sobre la misma lista. Por eso el encabezado del historial y el panel salen de una única función.

<a id="buckets"></a>
### 5.3 Buckets, `summarize` y oráculo (D-11)

```ts
export interface AmountBucket {
  readonly currency: CurrencyCode;
  readonly type: MovementType;
  readonly accountId: AccountId;
  readonly counterAccountId: AccountId | null;
  readonly categoryId: CategoryId | null;
  readonly merchantId: MerchantId | null;
  readonly month: YearMonth;         // substr(occurred_on, 1, 7)
  readonly totalMinor: MinorUnits;   // Σ amount_minor (> 0); el SQL debe comprobar Number.isSafeInteger al leerlo
  readonly count: number;            // número de movimientos
}
export function toBucket(m: Movement): AmountBucket;   // count = 1; la lista del historial se convierte así
// Núcleo único: lo usan el panel (buckets del SQL) y el historial (toBucket de cada fila).
export function summarize(buckets: readonly AmountBucket[], accountIds: readonly AccountId[] | null): readonly PeriodSummary[];
```

Los buckets salen de una consulta como esta:

```sql
SELECT currency, type, account_id, counter_account_id, category_id, merchant_id,
       substr(occurred_on, 1, 7) AS month, SUM(amount_minor) AS total_minor, COUNT(*) AS count
FROM movements WHERE /* MovementFilter traducido: período, cuentas, categorías, comercios, tipos, monedas */
GROUP BY currency, type, account_id, counter_account_id, category_id, merchant_id, month
```

- Las claves del bucket bastan para todas las cifras del MVP: resumen, desglose por categoría, ranking por comercio (`count` de los `expense` = compras), evolución mensual y efectos sobre un conjunto de cuentas.
- El filtro de **texto** no se traduce a SQL en v1, porque `normalizeName` necesita Unicode. Si hay texto, la capa de datos devuelve las filas filtradas por los demás criterios y el dominio aplica `matchesFilter` y `toBucket`.
- **Oráculo:** `summaryOracle(ms, f, ctx) = summarize(applyFilter(ms, f, ctx).map(toBucket), f.accountIds)`. La prueba de propiedad comprueba, con datos y filtros aleatorios en SQLite real, que `summarize(bucketsSQL(f))` es igual a `summaryOracle(ms, f)`, y lo mismo para cada función agregada de §5.4. La equivalencia entre buckets y oráculo ya se comprobó para EJ-01 en el script de verificación (en JS, sin SQLite).

Cada función agregada de §5.4 existe en dos formas:

- **Producción**, que recibe `buckets: readonly AmountBucket[]` y, cuando aplica, `accountIds`.
- **Oráculo**, que recibe `(movements, filter, ctx)` y equivale a aplicar la forma de producción sobre `applyFilter(...).map(toBucket)`.

En §5.4 se muestra la forma de oráculo, que es la que usan los EJ.

### 5.4 Firmas de las funciones de cálculo

```ts
// Efecto de un movimiento sobre UNA cuenta (D-04)
export function accountEffect(m: Movement, accountId: AccountId): MinorUnits;
// income/refund: +amount si accountId = m.accountId. expense: −amount si accountId = m.accountId.
// transfer: −amount si accountId = origen; +amount si accountId = destino; 0 en otro caso.

// Saldo a una fecha (D-07, R-06): (asOf ≥ openingDate ? openingBalanceMinor : 0) + Σ accountEffect(m, account.id) para m.occurredOn ≤ asOf.
// Los movimientos anteriores a la apertura cuentan desde su fecha; el saldo inicial, desde openingDate inclusive.
// "Saldo actual" = balanceOf(account, movements, today), con today la fecha civil local (R-05). Los movimientos con fecha futura cuentan desde su fecha.
export function balanceOf(account: Account, movements: readonly Movement[], asOf: CivilDate): Money;

export interface CombinedBalance {
  readonly currency: CurrencyCode;
  readonly amountMinor: MinorUnits;          // Σ balanceOf de TODAS las cuentas de la moneda (incluidas las archivadas, D-09)
  readonly archivedAmountMinor: MinorUnits;  // Σ balanceOf de las archivadas. Si ≠ 0 → nota "Incluye {importe} en cuentas archivadas" (R-07)
}
// Una entrada por cada moneda que tenga al menos una cuenta (archivadas incluidas), aunque el saldo sea 0. Orden por código.
export function combinedBalanceByCurrency(accounts: readonly Account[], movements: readonly Movement[], asOf: CivilDate): readonly CombinedBalance[];

export interface PeriodSummary {
  readonly currency: CurrencyCode;
  readonly income: MinorUnits;        // Σ income
  readonly grossExpense: MinorUnits;  // Σ expense
  readonly refunds: MinorUnits;       // Σ refund
  readonly netExpense: MinorUnits;    // grossExpense − refunds (puede ser < 0)
  readonly netFlow: MinorUnits;       // income − netExpense
  readonly movementCount: number;     // movimientos que coinciden (incluye transferencias)
  readonly accounts: null | {         // solo si filter.accountIds ≠ null
    readonly transfersIn: MinorUnits;   // Σ transfer con scope 'incoming'
    readonly transfersOut: MinorUnits;  // Σ transfer con scope 'outgoing'
    readonly balanceChange: MinorUnits; // netFlow + transfersIn − transfersOut = Σ accountEffect sobre S
  };
}
// = summarize(applyFilter(movements, filter, ctx).map(toBucket), filter.accountIds).
// Una entrada por cada moneda presente en los movimientos que coinciden; orden por código.
// filter.types se respeta; las transferencias nunca entran en income/expense/netFlow.
// Los movimientos con fecha futura cuentan si su fecha cae en el período (R-05).
export function periodSummary(movements: readonly Movement[], filter: MovementFilter, ctx: DomainContext): readonly PeriodSummary[];

export interface CategoryRow {
  readonly categoryId: CategoryId;
  readonly grossExpense: MinorUnits; readonly refunds: MinorUnits; readonly netExpense: MinorUnits;
  readonly sharePermille: number | null; // null si netExpense ≤ 0
}
export interface CategoryBreakdown {
  readonly currency: CurrencyCode;
  readonly rows: readonly CategoryRow[];  // orden: netExpense desc, normalizedName asc, id asc
  readonly shareBase: MinorUnits;         // Σ netExpense de las filas con netExpense > 0
  readonly totalNetExpense: MinorUnits;   // Σ netExpense de todas las filas (= periodSummary.netExpense)
}
// Fuerza types = ['expense', 'refund'] (intersección con filter.types, si lo trae).
// Porcentajes por mayor resto (§2.7) solo entre las categorías con neto > 0 (R-04). Las de neto ≤ 0 se listan aparte, con nota y sin porcentaje;
// totalNetExpense sigue siendo igual a los "Gastos" del panel.
export function categoryBreakdown(movements: readonly Movement[], filter: MovementFilter, ctx: DomainContext): readonly CategoryBreakdown[];

export type RankingMetric = 'amount' | 'frequency';
export interface MerchantRow {
  readonly merchantId: MerchantId;
  readonly grossExpense: MinorUnits; readonly refunds: MinorUnits; readonly netExpense: MinorUnits;
  readonly purchaseCount: number; // número de expense; los reembolsos NO restan (D-06)
}
export interface MerchantRanking {
  readonly currency: CurrencyCode;
  readonly rows: readonly MerchantRow[];
  readonly unassigned: { readonly netExpense: MinorUnits; readonly purchaseCount: number }; // gastos sin comercio
}
// 'amount':    orden por netExpense desc → purchaseCount desc → normalizedName asc → id asc. Incluye los comercios con solo reembolsos.
// 'frequency': solo purchaseCount > 0; orden por purchaseCount desc → netExpense desc → normalizedName asc → id asc.
export function merchantRanking(movements: readonly Movement[], filter: MovementFilter, metric: RankingMetric, ctx: DomainContext, limit?: number): readonly MerchantRanking[];

export interface MonthPoint {
  readonly month: YearMonth;
  readonly income: MinorUnits; readonly grossExpense: MinorUnits; readonly refunds: MinorUnits;
  readonly netExpense: MinorUnits; readonly netFlow: MinorUnits;
}
// Devuelve TODOS los meses de from a to, ambos incluidos, aunque estén en cero. Una serie por moneda:
// cada moneda presente en el rango, o las de filter.currencies.
// Ignora dateFrom/dateTo del filtro; el rango manda.
export function monthlyEvolution(movements: readonly Movement[], filter: MovementFilter, range: { from: YearMonth; to: YearMonth }, ctx: DomainContext):
  readonly { currency: CurrencyCode; points: readonly MonthPoint[] }[];
```

<a id="explicar-cifras"></a>
### 5.5 Cifra → movimientos que la explican: `explain` (D-11)

```ts
export type SummaryField = 'income' | 'grossExpense' | 'refunds' | 'netExpense' | 'netFlow' | 'transfersIn' | 'transfersOut' | 'balanceChange';
export type FigureRef =
  | { kind: 'summary';  base: MovementFilter; currency: CurrencyCode; field: SummaryField }
  | { kind: 'category'; base: MovementFilter; currency: CurrencyCode; categoryId: CategoryId; field: 'grossExpense' | 'refunds' | 'netExpense' }
  | { kind: 'merchant'; base: MovementFilter; currency: CurrencyCode; merchantId: MerchantId | null; metric: RankingMetric }
  | { kind: 'month';    base: MovementFilter; currency: CurrencyCode; month: YearMonth; field: 'income' | 'grossExpense' | 'refunds' | 'netExpense' | 'netFlow' }
  | { kind: 'balance';  currency: CurrencyCode; accountIds: readonly AccountId[]; asOf: CivilDate };
export function explain(ref: FigureRef): MovementFilter;
```

`explain` devuelve el filtro base con `currencies = [currency]` más:

| Cifra | Filtro añadido | Igualdad que debe cumplirse |
|---|---|---|
| income | `types: ['income']` | cifra = `listTotal` |
| grossExpense | `types: ['expense']` | cifra = −`listTotal` |
| refunds | `types: ['refund']` | cifra = `listTotal` |
| netExpense | `types: ['expense','refund']` | cifra = −`listTotal` |
| netFlow | `types: ['income','expense','refund']` | cifra = `listTotal` |
| transfersIn / transfersOut | `types: ['transfer']`, `transferScope: 'incoming'` / `'outgoing'` | cifra = `listTotal` / −`listTotal` |
| balanceChange | sin restricción de tipo (requiere `accountIds`) | cifra = `listTotal` |
| category (campo X) | `categoryIds: [id]` + tipos del campo X | como en las filas anteriores |
| merchant `amount` | `merchantIds: [id]`, `types: ['expense','refund']` | cifra = −`listTotal` |
| merchant `frequency` | `merchantIds: [id]`, `types: ['expense']` | cifra = número de filas de la lista |
| month | período = ese mes + tipos del campo | como en las filas anteriores |
| balance | `accountIds`, `dateFrom: null`, `dateTo: asOf` | cifra = Σ `openingBalanceMinor` (de las cuentas abiertas a `asOf`) + `listTotal` |

La propiedad general, que debe cubrirse con pruebas basadas en propiedades, es: para toda cifra del panel, `figure(ref) = sign(ref) × listTotal(applyFilter(ms, explain(ref)))`. En el historial, la suma se muestra con la misma convención que la cifra; los gastos aparecen en positivo.

<a id="validacion"></a>
### 5.6 `validateMovement`

```ts
export interface MovementDraft {
  readonly type: MovementType; readonly amountMinor: MinorUnits;
  readonly accountId: AccountId; readonly counterAccountId: AccountId | null;
  readonly categoryId: CategoryId | null; readonly merchantId: MerchantId | null;
  readonly refundOfId: MovementId | null; readonly occurredOn: CivilDate; readonly note: string | null;
}
export interface ValidationContext extends DomainContext {
  readonly movements: readonly Movement[];   // o un acceso equivalente a los reembolsos de un gasto
  readonly today: CivilDate;
  readonly editing: Movement | null;         // movimiento previo en una edición
  readonly amountReentered: boolean;         // la UI confirmó que se volvió a capturar el monto
  readonly confirmUnlinkRefunds: boolean;    // el usuario aceptó desenlazar reembolsos
}
export type ValidationCode =
  | 'AMOUNT_OUT_OF_RANGE' | 'INVALID_DATE' | 'NOTE_TOO_LONG'
  | 'ACCOUNT_NOT_FOUND' | 'ACCOUNT_ARCHIVED'
  | 'COUNTER_ACCOUNT_REQUIRED' | 'COUNTER_ACCOUNT_NOT_ALLOWED' | 'SAME_ACCOUNT' | 'CURRENCY_MISMATCH'
  | 'CATEGORY_REQUIRED' | 'CATEGORY_NOT_ALLOWED' | 'CATEGORY_KIND_MISMATCH' | 'CATEGORY_ARCHIVED'
  | 'MERCHANT_NOT_ALLOWED' | 'REFUND_LINK_NOT_ALLOWED' | 'REFUND_TARGET_INVALID' | 'REFUND_BEFORE_ORIGINAL'
  | 'REFUND_EXCEEDS_REMAINING' | 'EXPENSE_BELOW_REFUNDED' | 'EXPENSE_AFTER_REFUND' | 'EXPENSE_HAS_REFUNDS'
  | 'AMOUNT_REQUIRED_ON_CURRENCY_CHANGE';
export type WarningCode = 'FUTURE_DATE' | 'BEFORE_OPENING_DATE'; // no bloquean (R-05, R-06)
export type ValidationResult =
  | { ok: true; currency: CurrencyCode; warnings: readonly WarningCode[] }
  | { ok: false; errors: readonly { code: ValidationCode; field: keyof MovementDraft | null }[]; warnings: readonly WarningCode[] };
export function validateMovement(draft: MovementDraft, ctx: ValidationContext): ValidationResult; // devuelve TODOS los errores, no solo el primero
```

Reglas:

- **Monto:** `AMOUNT_OUT_OF_RANGE` si no se cumple INV-01.
- **Fecha:** `INVALID_DATE` (error) si no es una fecha civil válida. Dos advertencias que no bloquean:
  - `FUTURE_DATE` si `occurredOn > today`. La UI muestra la etiqueta "Fecha futura" (R-05).
  - `BEFORE_OPENING_DATE` si la fecha es anterior a la apertura de la cuenta de origen o de destino (R-06). El aviso indica que el saldo inicial podría ya incluir ese movimiento.
- **Cuentas archivadas:** `ACCOUNT_ARCHIVED` si la cuenta de origen o de destino está archivada. Excepción: en una edición se permite si esa cuenta no cambia.
- **Transferencia:** `COUNTER_ACCOUNT_REQUIRED`, `SAME_ACCOUNT` y `CURRENCY_MISMATCH`. Además, `CATEGORY_NOT_ALLOWED` y `MERCHANT_NOT_ALLOWED` si trae categoría o comercio.
- **Otros tipos:** `COUNTER_ACCOUNT_NOT_ALLOWED` si traen cuenta destino.
- **Categoría:** `CATEGORY_REQUIRED` (expense, refund), `CATEGORY_KIND_MISMATCH` y `CATEGORY_ARCHIVED`. Esta última solo aplica a una categoría nueva o cambiada.
- **Comercio:** `MERCHANT_NOT_ALLOWED` en income y transfer.
- **Reembolso enlazado:**
  - `REFUND_LINK_NOT_ALLOWED` si un tipo distinto de refund trae `refundOfId`.
  - `REFUND_TARGET_INVALID` si el original no existe, no es un expense o tiene otra moneda.
  - `REFUND_BEFORE_ORIGINAL` si la fecha del reembolso es anterior a la del original.
  - `REFUND_EXCEEDS_REMAINING` si `amount > original.amount − Σ` de los otros reembolsos enlazados.
- **Edición de un gasto con reembolsos:** ver §6.6.

---

## 6. Reglas específicas

<a id="transferencias"></a>
### 6.1 Transferencia atómica (D-04)

- Una transferencia es **una sola fila** con `account_id` (origen) y `counter_account_id` (destino), escrita en **una transacción**. No existen "mitades" que puedan quedar huérfanas.
- Para cualquier transferencia `t`: `accountEffect(t, origen) + accountEffect(t, destino) = 0`. Por eso no cambia el saldo combinado de la moneda.
- Restricciones: origen ≠ destino; misma moneda (MVP); ninguna de las dos cuentas archivada al crearla; sin categoría ni comercio.
- Las transferencias quedan **fuera** de ingresos, gastos y flujo neto, y **dentro** de la variación de saldo (D-07). Ver EJ-01, EJ-19 y EJ-18.

<a id="tarjeta-de-credito"></a>
### 6.2 Tarjeta de crédito y pago (D-05)

- Una cuenta `credit_card` tiene saldo ≤ 0 cuando hay deuda; la deuda se muestra como `−saldo`. El saldo inicial se captura como "deuda actual" y se guarda en negativo (`parseOpeningBalanceInput(..., 'debt')`).
- **Compra:** `expense` en la tarjeta, que cuenta como gasto en la fecha de compra.
- **Pago:** `transfer` desde la cuenta banco o efectivo hacia la tarjeta. Reduce la deuda y no es gasto, así que la compra no se cuenta dos veces.
- `creditLimitMinor` es informativo. "Disponible" = `creditLimitMinor + saldo` y puede ser negativo si hay sobregiro. No bloquea compras.
- Ejemplo (EJ-02): Banco 500000 y tarjeta con deuda inicial de 1.000,00 (`-100000`), por lo que el combinado es 400000.
  - Compras de 30000 y 20000: tarjeta −150000, combinado 350000.
  - Pago parcial de 60000: banco 440000, tarjeta −90000, combinado 350000.
  - Pago total de 90000: banco 350000, tarjeta 0, combinado 350000.
  - Gasto de noviembre: 50000, flujo neto −50000. Los pagos no aparecen como gasto.

<a id="reembolsos"></a>
### 6.3 Reembolsos (D-06)

| Caso | Regla | Ejemplo |
|---|---|---|
| Mismo período | El gasto neto del período baja. | EJ-03: gasto 10000 y reembolso 3000 → neto 7000 |
| Período distinto | Cuenta en el período de **su** fecha; el período del gasto no se reescribe. | EJ-04: octubre sigue con neto 8000; noviembre recibe −8000 de reembolso |
| Parcial | Se permiten varios reembolsos mientras la suma no supere el gasto. | EJ-03: 3000 + 7000 = 10000 |
| Excede | `REFUND_EXCEEDS_REMAINING`; la operación no se guarda. | EJ-03: 7500 con 7000 disponibles → rechazo; 1 con 0 disponible → rechazo |
| Neto negativo | Si los reembolsos superan a los gastos del período, categoría o comercio, el neto es negativo, se muestra tal cual con una nota y se excluye de los porcentajes. | EJ-04: noviembre neto −6000; EJ-15b: Ropa −2000 |
| Sin enlace | Se permite. La categoría de gasto es obligatoria (R-02) y no hay control de excedente. | EJ-12, después de desenlazar |
| Cuenta y moneda | La cuenta de un reembolso enlazado puede ser distinta de la del gasto, pero debe tener la **misma moneda** (R-03); si no, `REFUND_TARGET_INVALID`. | |
| Frecuencia | El ranking por frecuencia cuenta compras; un reembolso no resta. | EJ-14: Tienda A, 2 compras |
| Categoría y comercio | Se heredan del original al enlazar y se pueden editar. El reembolso cuenta en **su** categoría y **su** comercio. | |

<a id="archivado"></a>
### 6.4 Archivado (D-09)

- `archiveAccount(account, movements, today)` devuelve la advertencia `NONZERO_BALANCE` si `balanceOf(today) ≠ 0`. La advertencia no bloquea.
- Una cuenta archivada no aparece en los selectores de movimientos nuevos (`ACCOUNT_ARCHIVED`), pero sigue en el historial, los filtros, el panel, el combinado y la exportación. Se puede desarchivar.
- Si `CombinedBalance.archivedAmountMinor ≠ 0`, el combinado muestra la nota "Incluye {importe} en cuentas archivadas" (R-07).
- `canDeleteAccount` devuelve `ACCOUNT_HAS_MOVEMENTS` si la cuenta aparece como origen o destino de algún movimiento. Si no tiene movimientos, se puede eliminar.
- Las categorías archivadas siguen la misma lógica: no se ofrecen en movimientos nuevos, pero los existentes las conservan. Ver EJ-13.
- Al eliminar una institución, la app desasocia sus cuentas (`institution_id = NULL`) en la misma transacción, previa confirmación. La FK `RESTRICT` evita eliminarla por accidente.

<a id="fechas"></a>
### 6.5 Fechas y zonas horarias (D-10)

- `occurredOn` es la fecha civil que eligió el usuario. Por defecto es "hoy" en la zona del dispositivo, obtenida por la capa de UI con los métodos locales de `Date` (`getFullYear/getMonth/getDate`). El dominio recibe `today` como parámetro.
- La pertenencia a un período solo mira `occurredOn`. `createdAt` y `updatedAt` (UTC) sirven para ordenar dentro del día y para auditoría y sincronización.
- **Orden (D-10 ampliada):** `occurred_on DESC, created_at DESC, id DESC` en el historial, en `applyFilter` y en el SQL. El `id` es el desempate determinista para paginar por cursor (índice `idx_movements_occurred`, §4).
- **Saldo actual (R-05):** es el saldo a `today`, la fecha civil local. Un movimiento con fecha futura se permite, se etiqueta "Fecha futura" y afecta al saldo desde su fecha. En los resúmenes cuenta si su fecha cae en el período. Ver EJ-21.
- **Saldo inicial (R-06):** aplica desde `opening_date` inclusive; a una fecha anterior, el saldo no lo incluye. Se permiten movimientos anteriores a `opening_date`, con el aviso `BEFORE_OPENING_DATE`, y cuentan desde su fecha. Ver EJ-21.
- **Cruce de medianoche:** a las 23:30 del 2026-11-30 en UTC−05:00, el instante es `2026-12-01T04:30:00.000Z`. Hoy es `2026-11-30` y el movimiento pertenece a **noviembre**, aunque `createdAt` caiga en diciembre en UTC.
- **Cambio de zona:** si después el usuario viaja a UTC+09:00, ese movimiento **sigue en noviembre**. Solo cambia el "hoy" por defecto de los movimientos nuevos: el mismo instante sería `2026-12-01` local. Ver EJ-17.
- Los cambios de horario de verano no afectan, porque no se guardan horas locales.

<a id="edicion"></a>
### 6.6 Edición

Editar = validar el estado resultante completo con `validateMovement`, guardar en una transacción y recalcular todo, porque todo se deriva (D-12).

| Cambio | Regla |
|---|---|
| Monto | Se recalcula todo (EJ-10). En un gasto con reembolsos, el monto no puede quedar por debajo de lo reembolsado: `EXPENSE_BELOW_REFUNDED` (EJ-10b). En un reembolso, se revisa el disponible excluyéndose a sí mismo. |
| Cuenta (misma moneda) | Se permite si la cuenta nueva no está archivada y `occurredOn ≥` su apertura. |
| Cuenta con **otra moneda** | El entero guardado cambia de significado (exponente distinto), así que la UI obliga a capturar el monto de nuevo. Sin `amountReentered` → `AMOUNT_REQUIRED_ON_CURRENCY_CHANGE` (EJ-20). |
| Tipo | El resultado debe cumplir las reglas del tipo nuevo. P. ej.: income → expense exige una categoría de gasto (`CATEGORY_KIND_MISMATCH`); expense → transfer exige quitar categoría y comercio y elegir destino; transfer → otro tipo quita el destino. La UI limpia los campos que dejan de aplicar. |
| Gasto con reembolsos: cambio de tipo o de moneda | Sin `confirmUnlinkRefunds` → `EXPENSE_HAS_REFUNDS`. Con confirmación, los reembolsos se desenlazan en la misma transacción (como en §6.7). |
| Gasto con reembolsos: fecha posterior a un reembolso | `EXPENSE_AFTER_REFUND`. |
| Moneda de una cuenta | Solo si la cuenta no tiene movimientos (D-15). |
| Saldo inicial o apertura de una cuenta | Se recalculan todos los saldos. Si la apertura nueva queda después de algún movimiento, se avisa (`BEFORE_OPENING_DATE`, R-06), pero no se bloquea. |
| Tipo de cuenta | Al pasar a `cash` se limpia la institución; al dejar `credit_card` se limpia el límite. El saldo guardado no cambia de signo. |

<a id="borrado"></a>
### 6.7 Borrado (D-12)

- **Movimiento simple (R-01):** se borra **sin diálogo** de confirmación y aparece "Deshacer" durante unos 5 s. El borrado es definitivo cuando el aviso desaparece. La implementación del deshacer (retener la fila o reinsertarla) corresponde a Arquitectura; el resultado debe restaurar **exactamente** el estado anterior, incluidos los enlaces.
- Solo se pide confirmación al borrar un gasto con reembolsos enlazados y en el borrado total de datos (DAT-03).
- **Gasto con reembolsos enlazados:** confirmación específica, y "Deshacer" después. En una transacción: `UPDATE movements SET refund_of_id = NULL, updated_at = :ahora WHERE refund_of_id = :id; DELETE FROM movements WHERE id = :id;`. Los reembolsos **se conservan** y siguen contando como reembolsos en su período, lo que puede dejar un neto negativo (EJ-12).
- Una transferencia se borra de una vez, porque es una sola fila (EJ-11).

<a id="multimoneda"></a>
### 6.8 Monedas mezcladas (D-15)

- Cada cuenta tiene una moneda fija. Todos los resultados agregados son listas por moneda (`periodSummary`, `combinedBalanceByCurrency`, `categoryBreakdown`, `merchantRanking`, `monthlyEvolution`, `listTotal`). **No existe** un total mezclado ni un tipo de cambio en el MVP.
- Si el filtro abarca varias monedas, el panel muestra un bloque por moneda. Las gráficas se dibujan una por moneda o con selector de moneda; la UI lo decide.
- Una transferencia entre monedas distintas se rechaza (`CURRENCY_MISMATCH`, EJ-05). Ver CALC-F-09.

---

<a id="ejemplos"></a>
## 7. Ejemplos convertibles en pruebas (EJ)

Toda la aritmética de esta sección (EJ-01 a EJ-21) se comprobó con un script de verificación: una implementación de referencia en JS de las funciones de §5, más el esquema SQL de §4 ejecutado en SQLite. Los resultados se dan en unidades menores.

- Moneda: XXX (exponente 2), salvo que se indique otra.
- Apertura de las cuentas: 2026-11-01, salvo que se indique otra.
- Saldos: a 2026-11-30 (`asOf`), salvo que se indique otra fecha.
- Tupla de resumen: `{income, grossExpense, refunds, netExpense, netFlow}`.
- Los fixtures de Producto (p. ej. F-EJ01 en [PRODUCT](PRODUCT.md)) usan los mismos montos con fechas de diciembre. Los resultados en unidades menores son idénticos; solo cambia el período.

| ID | Tema | Estado inicial | Operaciones | Resultado esperado |
|---|---|---|---|---|
| EJ-01 | Caso base D-08 | Principal (bank) 100000; Ahorros (bank) 0 | m1 income 50000 Principal 11-03 (Sueldo)<br>m2 expense 12000 Principal 11-05 (Comida)<br>m3 transfer 20000 Principal→Ahorros 11-10 | Principal **118000**; Ahorros **20000**; combinado XXX **138000**<br>Nov `{50000, 12000, 0, 12000, 38000}`<br>Efecto de m3: −20000 + 20000 = 0<br>`balanceOf(Principal, 2026-10-31)` = 0 (sin saldo inicial, R-06, y sin movimientos); a 2026-11-04 = 150000 |
| EJ-02 | Tarjeta: compra, pago parcial y pago total | Banco 500000; Tarjeta (credit_card) −100000 (deuda 1.000,00), límite 500000. Combinado 400000 | expense 30000 Tarjeta 11-04; expense 20000 Tarjeta 11-06<br>transfer 60000 Banco→Tarjeta 11-15<br>transfer 90000 Banco→Tarjeta 11-25 | A 11-06: Tarjeta −150000, combinado 350000, disponible 350000<br>A 11-15: Banco 440000, Tarjeta −90000, combinado 350000<br>A 11-30: Banco 350000, Tarjeta **0**, combinado 350000, disponible 500000<br>Nov `{0, 50000, 0, 50000, −50000}` |
| EJ-03 | Reembolso parcial, total y excedente | Cuenta 100000 | g1 expense 10000 Ropa / Tienda A 11-05<br>r1 refund 3000 → g1 11-08<br>r2 refund 7500 → g1 11-12<br>r3 refund 7000 → g1 11-12<br>r4 refund 1 → g1 11-13 | Tras r1: Nov `{0, 10000, 3000, 7000, −7000}`, saldo 93000<br>r2: **rechazo** `REFUND_EXCEEDS_REMAINING` (disponible 7000)<br>r3: aceptado<br>r4: **rechazo** (disponible 0)<br>Final: Nov `{0, 10000, 10000, 0, 0}`, saldo 100000; Tienda A: 1 compra, neto 0 |
| EJ-04 | Reembolso en el mes siguiente; neto negativo | Cuenta 100000, apertura 2026-10-01 | g1 expense 8000 Hogar 10-28<br>r1 refund 8000 → g1 11-03<br>g2 expense 2000 Hogar 11-20 | Oct, idéntico antes y después de r1: `{0, 8000, 0, 8000, −8000}`<br>Nov `{0, 2000, 8000, −6000, 6000}`<br>Hogar en Nov: neto −6000, `sharePermille = null`<br>Saldo 2026-10-31 = 92000; 2026-11-30 = 98000 |
| EJ-05 | Multimoneda | A (bank, XXX) 100000; B (cash, JPY) 50000 | e1 expense 20000 A 11-02<br>e2 expense 3000 B 11-03<br>i1 income 10000 B 11-04<br>transfer 1000 A→B | `periodSummary` Nov = `[JPY {10000, 3000, 0, 3000, 7000}, XXX {0, 20000, 0, 20000, −20000}]`<br>Combinado `[JPY 57000, XXX 80000]`<br>transfer: **rechazo** `CURRENCY_MISMATCH`; nunca hay un total mezclado |
| EJ-06 | Exponente 0 (JPY), locale `es` | Yen (cash, JPY) 0 | Parseo: `1500`, `1.500`, `1500,5`, `1500,0`, `1500,`<br>expense 1500 11-02; income 100000 11-03<br>Promedios | `1500`→1500; `1.500`→1500; los otros tres → `TOO_MANY_DECIMALS`<br>Saldo **98500** (CSV `98500`)<br>Promedio de (1000, 1001) → 1001; de (−1000, −1001) → −1001; de (1000, 1000, 1001) → 1000 |
| EJ-07 | Exponente 3 (KWD), locale `es` | Cuenta KWD 1000 (1,000) | Parseo: `12,345`, `0,001`, `12,3`, `0,5`, `12,3456`<br>income 12345 11-02; expense 500 11-03 | 12345; 1; 12300; 500; `TOO_MANY_DECIMALS`<br>Saldo **12845** (CSV `12.845`) |
| EJ-08 | Límites y desbordamiento | Cuenta con saldo inicial 999999999999 | Parseo: `9.999.999.999,99`, `10.000.000.000,00`, `0,00`, `0,01`<br>9006 income de 999999999999 cada uno; después, 1 income más | 999999999999; `AMOUNT_OUT_OF_RANGE`; `AMOUNT_OUT_OF_RANGE`; 1<br>Saldo tras 9006 income = **9006999999990993** (≤ 9007199254740991)<br>Con 1 más: la suma exacta sería 9007999999990992 > MAX_SAFE → **`AmountOverflow`**, sin resultado |
| EJ-09 | Formato y decimales de más | n/a | Locale `es`: `12,345`, `12,30`, `12,3`, `12,`, `,5`, `  12,5 `, `1.234,56`, `12.345`, `0012,50`, `1.23,45`, `12,3,4`, `-5`, `1e3`, `12 345`, `,`, `""`<br>Locale `en-US`: `1,234.56`, `12.345` | `TOO_MANY_DECIMALS`; 1230; 1230; 1200; 50; 1250; 123456; 1234500; 1250; `INVALID_FORMAT` ×6; `EMPTY`<br>en-US: 123456; `TOO_MANY_DECIMALS` |
| EJ-10 | Editar el monto recalcula | a) Estado final de EJ-01<br>b) Estado final de EJ-03 | a) m2: 12000 → 15000<br>b) g1: 10000 → 9000 | a) Principal 115000; Ahorros 20000; combinado 135000; Nov `{50000, 15000, 0, 15000, 35000}`<br>b) **rechazo** `EXPENSE_BELOW_REFUNDED` (reembolsado 10000) |
| EJ-11 | Borrar recalcula | Estado final de EJ-01 | Borrar m3; después, borrar m1 | Tras borrar m3: Principal 138000; Ahorros 0; combinado **138000** (sin cambio); netFlow 38000<br>Tras borrar m1: Principal 88000; combinado 88000; Nov `{0, 12000, 0, 12000, −12000}` |
| EJ-12 | Borrar un gasto con reembolso enlazado | Cuenta 100000 | g1 expense 10000 Ropa 11-05; r1 refund 4000 → g1 11-12<br>Borrar g1 (confirmado); deshacer | Antes: saldo 94000; Nov `{0, 10000, 4000, 6000, −6000}`<br>Tras borrar: r1 existe con `refundOfId = null`; saldo **104000**; Nov `{0, 0, 4000, −4000, 4000}`<br>Deshacer: saldo 94000 y `r1.refundOfId = g1` |
| EJ-13 | Archivar conserva el historial y el saldo | Estado final de EJ-01 | Archivar Ahorros (2026-12-01)<br>expense 5000 en Ahorros; transfer Principal→Ahorros; eliminar Ahorros<br>Desarchivar; expense 5000 Ahorros 12-02 | Advertencia `NONZERO_BALANCE` (20000); combinado a 12-01 = 138000 con `archivedAmountMinor` **20000** → nota "Incluye 200,00 en cuentas archivadas" (R-07); netFlow de Nov = 38000<br>Filtro `{Nov, accountIds:[Ahorros]}` → [m3], `listTotal` = 20000<br>Las dos operaciones: `ACCOUNT_ARCHIVED`; eliminar: `ACCOUNT_HAS_MOVEMENTS`<br>Tras desarchivar: Ahorros 15000; combinado a 12-31 = 133000 |
| EJ-14 | El filtro por comercio coincide con el ranking | Cuenta 100000 | A: expense 6000 (11-02, a1), expense 2500 (11-09, a2), refund 1000 → a1 (11-15)<br>B: expense 2000 ×3 (11-03, 11-10, 11-17)<br>C: expense 7500 (11-20)<br>Sin comercio: expense 1000 (11-21) | Ranking `amount`: **A** (neto 7500, bruto 8500, reemb. 1000, 2 compras), **C** (7500, 1 compra), **B** (6000, 3 compras). A va antes que C por desempate en compras<br>Ranking `frequency`: B 3, A 2, C 1<br>`unassigned.netExpense` = 1000<br>`explain(merchant A, amount)` → [a1, a2, refund], −`listTotal` = **7500**<br>`explain(B, frequency)` → 3 filas<br>Nov `{0, 23000, 1000, 22000, −22000}`; saldo 78000 |
| EJ-15 | Porcentajes por mayor resto | a) Montos 3335 / 3335 / 3330<br>b) Ropa: expense 5000 el 10-20 | a) Reparto<br>b) Nov: Comida 10000, Ocio 10000, Transporte 10000; Ropa: refund 3000 → gasto del 10-20 y expense 1000 | a) Redondeo ingenuo 334 + 334 + 333 = 1001 ✗; mayor resto **334 / 333 / 333** = 1000<br>b) Permil Comida **334**, Ocio **333**, Transporte **333** (Σ 1000, desempate por nombre); Ropa neto −2000 → `null`<br>`shareBase` 30000; `totalNetExpense` 28000; Nov: bruto 31000, reembolsos 3000, neto 28000 |
| EJ-16 | Evolución mensual con un mes vacío | Cuenta 0 y Ahorro 0, apertura 2026-09-01 | income 100000 09-01; expense 30000 09-15<br>transfer 10000 Cuenta→Ahorro 10-10<br>expense 20000 11-05; refund 5000 → ese gasto 11-20<br>Rango 2026-09 a 2026-11 | 09 `{100000, 30000, 0, 30000, 70000}`<br>10 `{0, 0, 0, 0, 0}` (aparece, y la transferencia no cuenta)<br>11 `{0, 20000, 5000, 15000, −15000}`<br>Combinado a 11-30 = 55000 = 70000 + 0 − 15000 |
| EJ-17 | Cruce de medianoche y cambio de zona | Dispositivo en UTC−05:00 | Instante 2026-12-01T04:30:00.000Z: expense 4500 (`late`), con `occurredOn` = hoy<br>expense 1000 (`early`), `occurredOn` 2026-11-30, `createdAt` 2026-11-30T15:00:00.000Z<br>El usuario viaja a UTC+09:00 | Hoy en UTC−05:00 = **2026-11-30**; en UTC+09:00 = 2026-12-01<br>Nov grossExpense = **5500** antes y después del viaje<br>Diciembre: sin resumen<br>Orden canónico (DESC): [late, early] |
| EJ-18 | Validaciones de transferencia y fecha | Estado final de EJ-01 | transfer Principal→Principal<br>transfer con categoría<br>transfer de 0<br>expense en Principal el 10-31<br>expense sin categoría | `SAME_ACCOUNT`; `CATEGORY_NOT_ALLOWED`; `AMOUNT_OUT_OF_RANGE`; **se acepta** con el aviso `BEFORE_OPENING_DATE` (R-06); `CATEGORY_REQUIRED` |
| EJ-19 | Filtro por cuenta con transferencias | Estado final de EJ-01 | `periodSummary` de Nov con:<br>a) accountIds [Ahorros]<br>b) [Principal]<br>c) [Principal, Ahorros] | a) `{0,0,0,0,0}`, transfersIn 20000, transfersOut 0, balanceChange **20000**<br>b) `{50000, 12000, 0, 12000, 38000}`, transfersIn 0, transfersOut 20000, balanceChange **18000**; `explain(transfersOut)` → −`listTotal` = 20000<br>c) netFlow 38000, transfers 0 / 0 (interna), balanceChange 38000<br>Saldo explicado: 100000 + `listTotal({dateTo: 11-30, [Principal]})` = 100000 + 18000 = 118000 |
| EJ-20 | Edición que cambia cuenta, moneda o tipo | Estado final de EJ-05 | e1 → cuenta B (JPY) sin volver a capturar el monto<br>Lo mismo con monto 3000 recapturado<br>i1 → expense con categoría Sueldo<br>e1 → transfer con destino A y categoría | `AMOUNT_REQUIRED_ON_CURRENCY_CHANGE`<br>Recapturado: A 100000; B **54000**; Nov = `[JPY {10000, 6000, 0, 6000, 4000}]` (XXX ya no aparece)<br>`CATEGORY_KIND_MISMATCH`<br>`SAME_ACCOUNT` + `CATEGORY_NOT_ALLOWED` |
| EJ-21 | Fecha futura y movimiento anterior a la apertura (R-05, R-06) | Cuenta 100000, apertura **2026-11-10**; hoy = 2026-12-10 | expense 5000 el 11-05 (anterior a la apertura)<br>income 20000 el 12-20 (fecha futura) | El gasto se acepta con aviso `BEFORE_OPENING_DATE`; el ingreso, con aviso `FUTURE_DATE` ("Fecha futura")<br>Saldo a 11-04 = 0; a 11-09 = **−5000** (sin saldo inicial); a 11-10 = 95000<br>**Saldo actual** (a 12-10) = 95000; a 12-20 = 115000<br>Nov `{0, 5000, 0, 5000, −5000}`; Dic `{20000, 0, 0, 0, 20000}` (el futuro cuenta en su período)<br>Saldo explicado a 11-09: 0 + `listTotal` = −5000; a 12-10: 100000 + (−5000) = 95000 |

### 7.1 Pseudo-prueba modelo (EJ-01)

```ts
// src/domain/__tests__/ej-01.test.ts — modelo de estilo; los builders viven en src/domain/__tests__/builders.ts
import { balanceOf, combinedBalanceByCurrency, periodSummary, accountEffect, listTotal, explain, applyFilter } from '../index';
import { makeAccount, makeMovement, makeContext, money, NOV_2026, NO_FILTER } from './builders';

describe('EJ-01 (D-08): ingreso, gasto y transferencia', () => {
  const principal = makeAccount({ name: 'Principal', kind: 'bank', currency: 'XXX', openingBalanceMinor: 100000, openingDate: '2026-11-01' });
  const ahorros   = makeAccount({ name: 'Ahorros',   kind: 'bank', currency: 'XXX', openingBalanceMinor: 0,      openingDate: '2026-11-01' });
  const m1 = makeMovement({ type: 'income',   amountMinor: 50000, accountId: principal.id, occurredOn: '2026-11-03' });
  const m2 = makeMovement({ type: 'expense',  amountMinor: 12000, accountId: principal.id, occurredOn: '2026-11-05', categoryId: 'comida' });
  const m3 = makeMovement({ type: 'transfer', amountMinor: 20000, accountId: principal.id, counterAccountId: ahorros.id, occurredOn: '2026-11-10' });
  const accounts = [principal, ahorros];
  const movements = [m1, m2, m3];
  const ctx = makeContext({ accounts, movements });
  const nov = { ...NO_FILTER, dateFrom: '2026-11-01', dateTo: '2026-11-30' } as const;

  it('calcula los saldos por cuenta', () => {
    expect(balanceOf(principal, movements, '2026-11-30')).toEqual(money(118000, 'XXX'));
    expect(balanceOf(ahorros, movements, '2026-11-30')).toEqual(money(20000, 'XXX'));
  });

  it('el saldo combinado no cambia con la transferencia', () => {
    expect(combinedBalanceByCurrency(accounts, movements, '2026-11-30')).toEqual([{ currency: 'XXX', amountMinor: 138000, archivedAmountMinor: 0 }]);
    expect(accountEffect(m3, principal.id) + accountEffect(m3, ahorros.id)).toBe(0);
  });

  it('el resumen del período excluye la transferencia', () => {
    expect(periodSummary(movements, nov, ctx)).toEqual([
      expect.objectContaining({ currency: 'XXX', income: 50000, grossExpense: 12000, refunds: 0, netExpense: 12000, netFlow: 38000 }),
    ]);
  });

  it('D-11: el flujo neto es igual a la suma de la lista que lo explica', () => {
    const f = explain({ kind: 'summary', base: nov, currency: 'XXX', field: 'netFlow' });
    expect(applyFilter(movements, f, ctx).map((m) => m.id)).toEqual([m2.id, m1.id]); // orden canónico DESC (D-10)
    expect(listTotal(movements, f, ctx)).toEqual([money(38000, 'XXX')]);
  });

  it('antes de la apertura el saldo no incluye el saldo inicial (R-06)', () => {
    expect(balanceOf(principal, movements, '2026-10-31')).toEqual(money(0, 'XXX'));
  });
});
```

---

<a id="csv"></a>
## 8. Formato de exportación CSV v1 (D-17)

**Objetivo:** que el archivo sea legible en una hoja de cálculo hoy y re-importable sin pérdida en M3.

| Aspecto | Decisión | Motivo |
|---|---|---|
| Archivos | `finance-girl_movements_v1_<YYYYMMDD-HHmmss>.csv` y `finance-girl_accounts_v1_<YYYYMMDD-HHmmss>.csv`, con la misma marca de tiempo local. Se empaquetan en un único ZIP que se comparte con la hoja de compartir del sistema ([C-11](DECISIONS.md)). | D-17 pide movimientos y cuentas. Las categorías, los comercios y las instituciones van desnormalizados con su ID, así que dos archivos bastan para reconstruir lo usado. El respaldo completo (M3) cubre los catálogos que no se usan. |
| Codificación | **UTF-8 con BOM** (`EF BB BF`). | Sin BOM, Excel suele abrir el CSV con la codificación heredada del sistema y estropea acentos y ñ. Con BOM lo reconoce como UTF-8. Google Sheets y Numbers aceptan el BOM. El importador de M3 acepta archivos con y sin BOM. |
| Separador | Coma `,`. Fin de línea `CRLF`. Comillas dobles según RFC 4180: un campo con `,`, `"`, CR o LF va entre comillas y las comillas internas se duplican. | Es el estándar más interoperable. No se añade la línea `sep=,` porque rompe los parsers RFC y, según se ha reportado, hace que Excel ignore el BOM. En regiones con coma decimal, Excel puede abrir el archivo en una sola columna al hacer doble clic; se documenta en la ayuda el uso de "Datos > Desde texto/CSV" y la importación de Sheets (ver [preguntas abiertas](#preguntas-abiertas)). |
| Cabecera | Una fila de cabecera obligatoria, con nombres `snake_case` en inglés y orden fijo. Las columnas desconocidas se ignoran al importar. | Así el archivo admite versiones posteriores sin romper. |
| Versión | La columna `format_version` vale `1` en cada fila, y el nombre del archivo lleva `_v1_`. | Sobrevive a abrir y guardar en Excel (una línea de metadatos se perdería o rompería el parser). |
| Montos | Dos columnas: `*_minor` (entero, **fuente de verdad** para reimportar) y la decimal legible (punto decimal, sin miles, exactamente `exponente` decimales, signo `-` si aplica), más `currency_exponent`. | El entero no es ambiguo; la decimal sirve para leer y sumar en la hoja. |
| Fechas | `occurred_on` y `opening_date` como `YYYY-MM-DD`; marcas de tiempo `YYYY-MM-DDTHH:mm:ss.sssZ` (UTC). | ISO 8601, sin zona ambigua (D-10). |
| Valores nulos | Campo vacío. | |
| IDs | UUID v4 de §3.1 en todas las columnas `*_id`. | La reimportación de M3 hace un *upsert* por ID, así que exportar e importar dos veces no duplica nada. |
| Orden | Movimientos en orden canónico (D-10 ampliada: `occurred_on DESC, created_at DESC, id DESC`); cuentas por `created_at` y luego `id`. | Los archivos son deterministas, comparables y coinciden con el historial. |
| Inyección de fórmulas | En las columnas de **texto** (`*_name`, `note`), un valor que empieza por `=`, `+`, `-`, `@`, TAB o CR se exporta con un apóstrofo `'` delante. El importador quita un `'` inicial solo si va seguido de uno de esos caracteres. Las columnas de montos y numéricas **no se alteran**, aunque sean negativas (p. ej. `-1000.00`, `-100000`). | Mitigación estándar de la inyección de fórmulas en hojas de cálculo. |

**`movements.csv`**

```
format_version,movement_id,type,occurred_on,amount_minor,amount,currency,currency_exponent,net_flow,account_id,account_name,counter_account_id,counter_account_name,category_id,category_name,category_kind,merchant_id,merchant_name,refund_of_id,note,created_at,updated_at
```

`net_flow` es la contribución del movimiento al flujo neto: `+amount` en income y refund, `−amount` en expense y `0.00` en transfer. Sumar esa columna por moneda en una hoja da el flujo neto. Es una columna derivada: el importador la ignora.

**`accounts.csv`**

```
format_version,account_id,name,kind,currency,currency_exponent,opening_balance_minor,opening_balance,opening_date,institution_id,institution_name,credit_limit_minor,credit_limit,archived_at,balance_as_of,balance_minor,balance,created_at,updated_at
```

`balance_*` es el saldo derivado a `balance_as_of` (hoy) en el momento de exportar. El importador no lo usa como dato, sino como **verificación de integridad**: tras importar, recalcula el saldo y lo compara.

Ejemplo con EJ-01. Los IDs están abreviados para leerlo mejor; en el archivo real son UUID de 36 caracteres.

```
format_version,movement_id,type,occurred_on,amount_minor,amount,currency,currency_exponent,net_flow,account_id,account_name,counter_account_id,counter_account_name,category_id,category_name,category_kind,merchant_id,merchant_name,refund_of_id,note,created_at,updated_at
1,…0103,transfer,2026-11-10,20000,200.00,XXX,2,0.00,…0001,Principal,…0002,Ahorros,,,,,,,,2026-11-10T12:00:00.000Z,2026-11-10T12:00:00.000Z
1,…0102,expense,2026-11-05,12000,120.00,XXX,2,-120.00,…0001,Principal,,,…0010,Comida,expense,,,,"Cena, con amigos",2026-11-05T23:40:00.000Z,2026-11-05T23:40:00.000Z
1,…0101,income,2026-11-03,50000,500.00,XXX,2,500.00,…0001,Principal,,,…0011,Sueldo,income,,,,,2026-11-03T15:02:11.000Z,2026-11-03T15:02:11.000Z
```

```
format_version,account_id,name,kind,currency,currency_exponent,opening_balance_minor,opening_balance,opening_date,institution_id,institution_name,credit_limit_minor,credit_limit,archived_at,balance_as_of,balance_minor,balance,created_at,updated_at
1,…0001,Principal,bank,XXX,2,100000,1000.00,2026-11-01,,,,,,2026-12-10,118000,1180.00,2026-11-01T10:00:00.000Z,2026-11-01T10:00:00.000Z
1,…0002,Ahorros,bank,XXX,2,0,0.00,2026-11-01,,,,,,2026-12-10,20000,200.00,2026-11-01T10:01:00.000Z,2026-11-01T10:01:00.000Z
```

La reimportación (M3) solo está garantizada sobre el archivo original. Si el usuario lo guarda desde Excel, las fechas o los números pueden cambiar de formato; por eso `*_minor` y los ID son la fuente de verdad, y el importador debe validar cada fila con `validateMovement`.

---

<a id="calculos-futuros"></a>
## 9. Catálogo de cálculos futuros (CALC-F)

Reglas comunes a todos:

- Las tasas se guardan como **cadena decimal**, nunca como `float`.
- Los cálculos intermedios usan decimal de precisión arbitraria o enteros escalados (`BigInt × 10^k`, con k ≥ 18). La librería concreta la elige Arquitectura; también debe confirmar que el soporte de `BigInt` en Hermes es suficiente.
- Hay un único redondeo explícito, a la unidad menor, al final de cada valor que se muestra o se persiste.
- Cada fórmula se prueba con una tabla de referencia.
- Los resultados se rotulan como "estimación" cuando dependen de condiciones de un emisor.
- Los ejemplos numéricos de esta sección también se comprobaron con el script de verificación.

| ID | Cálculo | Fórmula / método | Entradas | Precisión y redondeo | Hito | Riesgos |
|---|---|---|---|---|---|---|
| CALC-F-01 | Compras en cuotas **sin** intereses | `cuota_k = floor(P/n) + (k ≤ P mod n ? 1 : 0)`. Ejemplo: 100000 en 3 → 33334, 33333, 33333. La compra se registra completa como gasto en su fecha (D-05); el plan de cuotas es un compromiso que proyecta los pagos de la tarjeta, no son movimientos. | P, n, fecha de la primera cuota | Enteros exactos; el reparto de la unidad sobrante (primera o última cuota) es configurable | M3 | Cada emisor reparte los céntimos y fija las fechas a su manera; puede haber comisiones; el nombre y las reglas cambian por país. |
| CALC-F-02 | Cuotas **con** interés | `c = P·i / (1 − (1+i)^−n)`, con `i` la tasa periódica. Desde una tasa efectiva anual: `i = (1+TEA)^(1/12) − 1` (potencia fraccionaria → decimal arbitrario) | P, tasa y su tipo (nominal o efectiva), n, impuestos y seguros | Decimal arbitrario; cada cuota se redondea "half away from zero" y la última ajusta el residuo | M4 | Los indicadores de costo total y su fórmula están regulados y cambian por país; puede haber impuestos sobre los intereses. La app estima y no sustituye al estado de cuenta. |
| CALC-F-03 | Interés de tarjeta por saldo promedio diario | `SPD = Σ_d saldoDeudor_d / D`; `interés = round(Σ_d saldoDeudor_d × tasaAnual / base)`, con base 360 o 365 según el emisor. Ejemplo: 10 días a 100000 y 20 días a 40000 → SPD 60000; tasa anual 36 % y base 365 → 1775. | Saldos diarios (derivables de los movimientos), fecha de corte, tasa, base, período de gracia | Suma exacta de enteros; tasa decimal; un redondeo final | M4 | El método cambia según el emisor (si incluye o no las compras nuevas, la gracia, el pago mínimo), puede haber topes legales de tasa y se necesita modelar el ciclo de corte. |
| CALC-F-04 | Amortización de préstamos (sistema francés) | Cuota fija `c` (como en F-02). `interés_k = round(saldo_{k−1}·i)`; `capital_k = c − interés_k`; la última cuota liquida el saldo. Ejemplo: 10000000 al 1 % mensual en 12 meses → c = 888488; cuota 1: interés 100000, capital 788488, saldo 9211512; cuota 12: 888485 (interés 8797); intereses totales 661853. | P, i, n, fecha de inicio | Decimal arbitrario para `c`; enteros por período | M4 | Requiere un tipo de cuenta "préstamo" que no existe en el MVP; seguros, comisiones y prepagos; la regulación cambia por país. |
| CALC-F-05 | Proyección de ahorro con aporte periódico | `FV = PV(1+i)^n + A·((1+i)^n − 1)/i`, con aportes al final del período (×(1+i) si son al inicio); con `i = 0`: `PV + n·A`. Ejemplo: A = 10000/mes, i = 0,5 %/mes, n = 12, PV = 0 → 123356. | PV, A, i, n, momento del aporte | Decimal arbitrario; un redondeo al final | M2 | El rendimiento no está garantizado; impuestos e inflación. Hay que rotularlo como proyección y no como asesoría (la asesoría de inversión está regulada). |
| CALC-F-06 | Meta de ahorro: aporte necesario | `A = (FV − PV(1+i)^n)·i / ((1+i)^n − 1)`; con `i = 0`: `(FV − PV)/n`. Se redondea **hacia arriba** (techo) para que la meta se alcance. Ejemplo: FV 120000 en 12 meses → 10000 con i = 0; 9728 con i = 0,5 %. Progreso = asignado / FV (permil). | FV, PV, i, n | Decimal arbitrario + techo (ver [discrepancias](#discrepancias)) | M2 | Hay que decidir si una meta "aparta" saldo de una cuenta o es solo un seguimiento. |
| CALC-F-07 | Presupuesto: consumo frente a límite | `consumo` = gasto neto D-06 de las categorías del presupuesto en el período, en la misma moneda. `restante = límite − consumo`; `%` = consumo/límite (permil, redondeo solo para mostrar). Proyección lineal = `consumo × díasPeríodo / díasTranscurridos`. "Excedido" si consumo > límite. | Límite (Money), categorías, período | Enteros; derivados "half away from zero" | M2 | Bajo. Decisión de producto: un reembolso de un gasto del mes anterior reduce el consumo actual (coherente con D-06). |
| CALC-F-08 | Promedios móviles | `SMA_k(t) = (1/k)·Σ_{j=0}^{k−1} x_{t−j}`, con `x` = gasto neto (o flujo) mensual de `monthlyEvolution`. Los meses vacíos cuentan como 0. Con menos de k meses de historia → "insuficiente". | Serie mensual, k | Numerador entero exacto; `divRoundHalfAwayFromZero` para mostrar | M2 | Bajo. Interpretar con cuidado si hay pocos datos. |
| CALC-F-09 | Conversión de moneda | `dst_minor = round(src_minor × tasa × 10^(e_dst − e_src))`. La tasa se guarda como cadena decimal con base y cotizada, fuente, fecha y hora. Una transferencia entre monedas guarda **los dos montos** (`amount_minor` y un nuevo `counter_amount_minor`), y la tasa queda implícita. Los totales "equivalentes" se rotulan como aproximados y nunca reemplazan los totales por moneda. | Montos, tasa con su fuente y fecha | Decimal arbitrario, un redondeo | M4 (la transferencia entre monedas podría adelantarse; requiere esquema v2) | Fuente de tasas por decidir (licencia, frecuencia, funcionamiento sin conexión; p. ej., tasas de referencia de un banco central). La tasa de referencia no es la que aplica el banco. En algunos países hay control cambiario o varias tasas oficiales. |
| CALC-F-10 | Fechas de recurrencia | Mensual el día `d` desde una fecha ancla: `fecha_k = (año, mes + k, min(d, últimoDía))`, calculada siempre **desde el ancla**, sin derivar de la anterior (31-01 → 28-02 → 31-03). | Ancla, frecuencia, d | Aritmética de fechas civiles, sin zonas | M3 | Bajo. Hay que decidir si una ocurrencia vencida se crea sola o espera confirmación. |

---

<a id="preguntas-abiertas"></a>
## 10. Preguntas abiertas del dominio

1. **País y moneda principal:** siguen abiertos. Afectan a la lista de monedas visible, al formato por defecto, a las categorías iniciales y a CALC-F-01 a F-04.
2. ~~Movimientos con fecha futura~~: **resuelta por R-05** (§6.5, EJ-21).
3. **Normalización de ñ:** `normalizeName` iguala "Peña" con "Pena". ¿Se acepta (favorece la deduplicación) o se preserva la ñ?
4. **Comercio en ingresos:** hoy no se permite (INV-05). ¿Producto quiere un "pagador" en los ingresos?
5. **Saldo inicial positivo de una tarjeta** (saldo a favor): `mode: 'debt'` no lo permite. Producto propone no incluirlo en M1 y resolverlo con un pago posterior (PQ-09 de [PRODUCT](PRODUCT.md)). El modelo ya admite saldos positivos en una tarjeta, así que solo cambiaría la captura.
6. **Ciclo de corte de la tarjeta:** el MVP cuenta las compras en la fecha de compra (D-05). ¿Hace falta una vista "por estado de cuenta" en el MVP o se deja para M4 (CALC-F-03)?
7. **Variante del CSV para Excel en regiones con coma decimal** (`;` como separador y `,` decimal): ¿se ofrece una opción "Excel (región)" además del formato canónico v1?
8. **Unicidad del nombre de cuenta:** hoy no se exige. ¿Hay que advertir de duplicados?
9. **Subcategorías:** no están en v1. Si llegan en M2 (presupuestos), requieren `parent_id` y una regla de agregación.
10. **Comisiones y retiros de efectivo:** hoy se registran como transferencia + gasto aparte. ¿Producto quiere un atajo de "transferencia con comisión" (dos filas en una transacción)?
11. **Reembolso que entra en otra moneda** (p. ej., una compra con tarjeta en XXX devuelta en efectivo en otra moneda): hoy no se puede enlazar (`REFUND_TARGET_INVALID`). Se resolvería con CALC-F-09.
12. **Cambios futuros de exponente ISO** (redenominaciones): requieren una migración de datos explícita. ¿Política?
13. **Límites de texto** (nota de 500, nombres de 40 a 60): ¿Producto o UX los confirman?
14. **Categoría semilla de cargos financieros:** comisiones e intereses de la tarjeta caen hoy en "Otros gastos". ¿Se añade una semilla "Comisiones e intereses" (expense)? Si se añade después de M1, debe ir con un UUID fijo nuevo en una migración.
15. **Traducción de las semillas:** si en el futuro hay otros idiomas, ¿cómo se distingue una semilla que el usuario renombró de una que no? Propuesta: comparar `name` con el nombre original de la semilla.

---

<a id="discrepancias"></a>
## 11. Discrepancias propuestas al coordinador

Ninguna contradice las decisiones vigentes; son aclaraciones o extensiones que conviene ratificar. Las que quedaron resueltas por el coordinador se indican como tales.

1. **"XXX" con 2 decimales (convención del brief).** En ISO 4217, XXX ("sin moneda") no tiene unidad menor ("N.A."). Se respeta la convención en la documentación, pero se propone que el código **no** incluya XXX en la tabla de producción. Las pruebas deben usar una tabla inyectada de prueba (§2.2). *Motivo:* evitar que una moneda de ejemplo llegue a la tienda.
2. **Extensión de `MovementFilter` (D-11, ratificada en su forma de buckets + `summarize` + oráculo, §5.3):** se añaden las dimensiones `currencies` y `transferScope`, y el valor `null` dentro de las listas de categorías y comercios ("sin categoría" y "sin comercio"). *Motivo:* sin ellas no se pueden explicar con exactitud las cifras por moneda (D-15), las transferencias que entran o salen de una cuenta ni el gasto sin comercio. Además, la suma de la lista no podría igualar la cifra.
3. **Copia de la moneda en `movements.currency`:** se añade un campo que el brief no menciona, protegido por triggers (§3.2). *Motivo:* simplifica la agrupación por moneda, el CSV y la sincronización; es seguro porque D-15 hace la moneda inmutable.
4. **Movimientos anteriores a `opening_date`.** **Resuelta por R-06** y aplicada: se permiten con aviso y el saldo inicial cuenta desde `opening_date` inclusive. Solo se deja constancia de un riesgo: si el usuario captura un saldo inicial que ya incluye movimientos que después registra con fecha anterior, esos movimientos se cuentan dos veces. *Mitigación aplicada:* el texto del aviso `BEFORE_OPENING_DATE` lo explica (§5.6). *Propuesta opcional (sin cambiar R-06):* en el formulario, ofrecer "mover la fecha de apertura" como acción del aviso.
5. **Redondeo hacia arriba en CALC-F-06 (M2):** el aporte necesario para una meta se redondea con techo, no "half away from zero" como dice D-03. *Motivo:* con el redondeo de D-03 el usuario podría quedarse 1 unidad menor por debajo de la meta. Propuesta: que D-03 admita excepciones documentadas para los valores "objetivo" (no de presentación).
6. ~~Porcentajes con netos negativos~~: **resuelta por R-04** y aplicada en §2.7, §5.4 (`categoryBreakdown`) y EJ-15b.

**Resolución del coordinador (2026-12-10):** 1 → C-06; 2 → C-07; 3 → C-08; 4 → C-09; 5 → C-10; 6 → R-04. Además: empaquetado CSV → C-11; categoría "Comisiones e intereses" → C-12; tablas `STRICT` y `BigInt` → C-13. Detalle en [DECISIONS.md](DECISIONS.md).

---

<a id="sincronizacion"></a>
## 12. Sincronización y cuenta (D-21, ADR 0002)

> Añadida el 2026-12-10 por el coordinador. Enmienda el esquema v1 de §4: como aún no hay código, estas columnas y tablas forman parte de la **misma migración 1**.

### 12.1 Cambios en el esquema v1

- **Columnas nuevas** en `institutions`, `accounts`, `categories`, `merchants` y `movements`:
  - `deleted_at TEXT NULL`, con el mismo formato UTC que `updated_at` (tombstone, C-03);
  - `updated_by TEXT NOT NULL`, el `device_id` que escribió la versión, para el desempate de LWW (C-20). `updated_at` crece estrictamente en cada escritura de la fila (`nextVersionTimestamp`).
  - Borrar marca `deleted_at` y actualiza `updated_at`; "Deshacer" vuelve a `NULL`.
  - Todas las consultas de lectura, los índices parciales y los triggers de §4 añaden `deleted_at IS NULL`. Un movimiento marcado no cuenta en ningún saldo, suma, ranking ni reembolso pendiente.
  - Desenlazar reembolsos al borrar un gasto (§6.7) sigue igual: `refund_of_id = NULL` en los reembolsos vivos.
- **Tablas locales nuevas** (no se sincronizan):

```sql
CREATE TABLE sync_outbox (            -- cambios locales pendientes de subir
  entity      TEXT NOT NULL CHECK (entity IN ('institution','account','category','merchant','movement')),
  id          TEXT NOT NULL,
  queued_at   TEXT NOT NULL,
  PRIMARY KEY (entity, id)            -- una entrada por fila: se sube su estado más reciente
) STRICT;

CREATE TABLE sync_state (             -- una sola fila
  singleton        INTEGER NOT NULL PRIMARY KEY CHECK (singleton = 1),
  device_id        TEXT    NOT NULL,  -- UUID del dispositivo, desempate de LWW
  user_id          TEXT    NULL,      -- NULL = sin cuenta (solo local)
  last_server_seq  INTEGER NOT NULL DEFAULT 0,  -- cursor de pull
  applying_remote  INTEGER NOT NULL DEFAULT 0 CHECK (applying_remote IN (0,1)),
  last_synced_at   TEXT    NULL
) STRICT;
```

- Cada escritura local de una entidad hace `INSERT OR REPLACE INTO sync_outbox`, en la misma transacción. Así se acumulan cambios aunque no haya sesión: al crear la cuenta se sube todo.
- Los triggers de validación de §4 se envuelven con `WHEN (SELECT applying_remote FROM sync_state) = 0 AND …`. Al aplicar cambios remotos no abortan: las violaciones se detectan después (§12.4).

### 12.2 Esquema del servidor (Postgres, Supabase)

- Mismas tablas y columnas con tipos de Postgres (`uuid`, `bigint` para unidades menores, `date`, `timestamptz`), más:
  - `user_id uuid not null references auth.users on delete cascade`;
  - `server_seq bigint not null`, asignado por trigger desde una secuencia global en cada INSERT/UPDATE.
- RLS activado en todas las tablas: `using (user_id = auth.uid()) with check (user_id = auth.uid())`. Las tablas no se exponen a la Data API; el acceso es por RPC (`security invoker`).
- RPC:
  - `push_changes(rows jsonb)`: por cada fila, la aplica solo si `incoming.updated_at > stored.updated_at` (desempate: `device_id` mayor). Devuelve el `server_seq` máximo aplicado.
  - `pull_changes(since bigint, lim int)`: devuelve las filas con `server_seq > since` ordenadas por `server_seq`, incluidas las marcadas con `deleted_at`.
- Las CHECK del servidor validan el formato y los límites de cada fila (D-02, D-10). Las invariantes entre filas no se validan en el servidor (§12.4).

### 12.3 Protocolo

1. **Push:** lee `sync_outbox` en lotes de 500 y envía el estado actual de cada fila. Con respuesta OK, borra esas entradas de la cola, salvo las que cambiaron mientras tanto (se comparan por `updated_at`).
2. **Pull:** `pull_changes(last_server_seq)` en lotes. Cada lote se aplica en una transacción con `applying_remote = 1` y `PRAGMA defer_foreign_keys = ON`, en el orden institutions → accounts → categories → merchants → movements. Una fila remota reemplaza a la local solo si su `updated_at` es mayor (desempate por `device_id`). Al final se actualiza `last_server_seq`.
3. **Cuándo:** al abrir la app, al volver a primer plano, unos 5 s después de la última escritura (*debounce*) y con "Sincronizar ahora". Nunca bloquea la interfaz: sin conexión, todo sigue funcionando y la cola espera.
4. **Primer inicio de sesión en un dispositivo:** si hay filas locales, primero se hace push (la fusión es por UUID y las categorías semilla comparten IDs, §3.6) y después un pull completo desde 0.
5. **Cerrar sesión:** si `sync_outbox` no está vacía, se avisa de que hay cambios sin subir. La usuaria elige "Conservar los datos en este teléfono" (queda en modo local) o "Borrar los datos de este teléfono".
6. **Purga de tombstones:** en el servidor, las filas con `deleted_at` de más de 90 días se eliminan. Un dispositivo que lleva más de 90 días sin sincronizar hace un pull completo y reconcilia por ID.

### 12.4 Conflictos e invariantes

- **LWW por fila.** Los saldos y los agregados nunca entran en conflicto porque son derivados (D-12).
- Tras cada pull se ejecuta `validateStore(snapshot)`, una función pura del dominio que revisa las invariantes entre filas:
  - reembolsos que superan el gasto original;
  - transferencias entre monedas distintas;
  - categoría archivada o de tipo incorrecto;
  - referencias a filas marcadas como borradas.

  Las violaciones se listan en "Revisar conflictos" para que la usuaria las resuelva; nunca se corrigen en silencio.
- **Ejemplos para pruebas:**
  - **EJ-S1, convergencia:** el dispositivo A edita el monto de M y el B edita su nota después (`updated_at` mayor). Tras sincronizar ambos, los dos tienen la versión de B; LWW es por fila y la edición de A se pierde. Se documenta y la usuaria lo sabe.
  - **EJ-S2, borrado frente a edición:** A borra M y B lo edita antes. Gana el `updated_at` mayor: si gana el borrado, M desaparece en ambos.
  - **EJ-S3, teléfono nuevo:** el estado de EJ-01 en A, sincronizado. B vacío inicia sesión y obtiene Principal 118000, Ahorros 20000, combinado 138000 y flujo neto 38000.
  - **EJ-S4, idempotencia:** aplicar dos veces el mismo lote de pull no cambia nada.
