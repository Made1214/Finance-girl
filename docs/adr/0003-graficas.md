# ADR 0003 — Gráficas: SVG a medida con react-native-svg

- **Estado:** Aceptado con verificación pendiente en dispositivos físicos (2026-12-11)
- **Resuelve:** DA-05 de [ROADMAP](../ROADMAP.md), spike B-08 ([ARCHITECTURE §6](../ARCHITECTURE.md#6-gráficas--plan-del-spike-m0))
- **Relacionado:** D-20 (accesibilidad), PAN-02..PAN-05 de [PRODUCT](../PRODUCT.md), [ADR 0001](0001-stack-movil.md) (R1)

## Contexto

El panel necesita tres gráficas: evolución mensual (G1), gastos por categoría (G2) y ranking de
comercios (G3). D-20 exige que cada barra sea enfocable con TalkBack/VoiceOver, que nada dependa
solo del color y que haya una tabla alternativa. ARCHITECTURE §6 preveía un spike con cuatro
candidatas en tres teléfonos físicos.

En este entorno no hay dispositivos físicos. Lo que sí se puede verificar —instalación con Expo,
dependencias declaradas, licencia, mantenimiento, peso del bundle, accesibilidad en pruebas y
render— basta para descartar candidatas por criterios eliminatorios y elegir. Las mediciones de
rendimiento en dispositivo (K2, K3) quedan como condición de verificación (abajo).

## Evaluación (datos de npm del 2026-12-11)

| Candidata | Versión / licencia / mantenedores | Dependencias nativas | Resultado |
|---|---|---|---|
| C1 `victory-native` | 44.0.0 · MIT · 10 | Pide `react-native-skia` ≥ 2.15.5 < 3 (otro paquete, cuya última versión es 3.14.0), Reanimated ≥ 4.1.7, Worklets, Gesture Handler. Expo SDK 58 trae `@shopify/react-native-skia` 2.14.0 | **K1 falla:** no hay combinación que cumpla sus dependencias con las versiones de Expo SDK 58 sin salirse de `expo install`. Además, Skia añade varios MB nativos y la librería no documenta accesibilidad |
| C2 `react-native-gifted-charts` | 1.4.83 · MIT · **1** | `react-native-svg` + `expo-linear-gradient` | Pasa K1/K8, pero K7 bajo (un mantenedor) y sin API de accesibilidad por barra (K4 ≤ 2) |
| C3 `react-native-svg` + código propio | 15.16 · MIT · Software Mansion | Solo `react-native-svg` (incluido en Expo Go y en el SDK) | K1 ✔ (`npx expo install`, expo-doctor 20/20). K4 = 3 por diseño. K6: +0,2 MB de JS (bundle Hermes de 4,61 a 4,81 MB); el peso nativo, por medir en APK |
| C4 `@wuba/react-native-echarts` | 3.1.1 · MIT · **1** (+ `echarts` 6.1.0, Apache-2.0, 60 MB desempaquetado) | Skia o SVG + Gesture Handler + zrender | Sin actualización desde julio de 2026, sin soporte documentado de Expo ni accesibilidad; bundle grande (K6 bajo) |

## Decisión

Se adopta **C3: `react-native-svg` con geometría propia** (sin d3: la escala lineal con marcas
1-2-5 y las columnas caben en `src/ui/charts/scale.ts`, probado en Node).

- **Evolución mensual (G1):** columnas agrupadas Ingresos/Gastos por mes en SVG
  (`SvgCharts.tsx`). Un solo eje Y desde 0, rejilla recesiva, barras ≤ 16 px con esquinas
  superiores de 4 px y 2 px entre barras.
- **Categorías y comercios (G2, G3):** barras horizontales con View, como ya estaban: nombre,
  importe y porcentaje como texto directo en cada barra (CA-PAN-03-7). Es la forma recomendada
  para rankings y no necesita SVG.
- **Interacción:** tocar un mes lo selecciona y muestra su detalle (importes de cada serie, flujo
  neto, saldo al cierre) con "Ver movimientos", que abre Movimientos filtrado por ese mes
  (CA-PAN-02-5). Es el equivalente táctil del *tooltip*. Las filas de la tabla abren el mes
  directamente.
- **Accesibilidad (D-20):**
  - cada mes es un botón de alto completo con etiqueta tipo "diciembre de 2026. Ingresos 500,00,
    gastos 120,00, flujo neto 380,00, saldo al cierre 1.380,00" y estado `selected`;
  - la leyenda y el detalle nombran las series con texto (identidad nunca solo por color);
  - "Ver como tabla" sigue disponible (A11Y-G1);
  - con escala de texto > 1,5 la gráfica se sustituye por la lista de barras con View, que no
    solapa etiquetas (K4: "texto al 200 % sin solapes o degradación");
  - sin animaciones (A11Y-10).
- **Color:** las series tienen tokens propios (`chartIncome`, `chartExpense`, `chartGrid` en
  `theme.ts`), elegidos para cada modo y validados con el validador de paletas:

  | Modo | Ingresos | Gastos | CVD ΔE (peor) | Visión normal ΔE | Contraste vs. superficie |
  |---|---|---|---|---|---|
  | Claro (`#FFFFFF`) | `#2A78D6` | `#C7407A` | 15,1 (protan) | 26,5 | ≥ 3:1 ambos |
  | Oscuro (`#1F1B22`) | `#4B9CF0` | `#E2649A` | 14,0 (protan) | 24,8 | ≥ 3:1 ambos |

  El color sigue a la serie (ingresos siempre azul, gastos siempre magenta), no a la posición.
  No se usan los colores de estado (verde/rojo) para series.
- Las pantallas solo conocen `ChartAdapter` (`src/ui/charts`), así que cambiar de librería sigue
  sin tocar pantallas.

## Consecuencias

- Una sola dependencia nativa nueva, mantenida por Software Mansion e incluida en el SDK de Expo:
  sin red ni telemetría, sin cambios en el privacy manifest.
- Más código propio (≈ 300 líneas) a cambio de control total de accesibilidad y tamaño. Gestos
  avanzados (zoom, arrastre) no están previstos; si un hito los pide, se reevalúa.
- `metro.config.js` registra la extensión `.wasm`, necesaria para que el build web (solo de
  revisión, con datos de ejemplo) empaquete expo-sqlite.

## Verificación pendiente (condición de este ADR)

En el primer *development build* en teléfonos físicos (un Android de gama baja y un iPhone del
mínimo soportado), en build *release*:

1. K2: G1–G3 se ven bien en claro y oscuro; TalkBack/VoiceOver recorren los meses en orden.
2. K3: primer render del panel con 12 meses ≤ 250 ms (p95) y desplazamiento ≥ 55 fps de media.
3. K6: incremento del APK arm64 y del IPA por `react-native-svg` ≤ 3 MB.

Si K3 falla en gama baja, antes de cambiar de librería se prueba reducir nodos SVG (un `Path` por
serie en lugar de uno por barra). Si aun así falla, se activa R1 de [ADR 0001](0001-stack-movil.md).
