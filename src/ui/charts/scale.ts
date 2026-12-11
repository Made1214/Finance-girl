/**
 * Geometría pura de las gráficas SVG (ADR 0003): escala lineal con marcas "redondas" y posiciones de
 * columnas. Sin React ni react-native-svg, para probarla en Node.
 */

/** Marcas del eje Y desde 0: paso 1, 2 o 5 × 10^k (enteros), cubriendo `max`. */
export function niceTicks(max: number, target = 4): readonly number[] {
  if (!Number.isFinite(max) || max <= 0) return [0];
  const raw = max / Math.max(1, target);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow);
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

export interface ColumnRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ColumnSlot {
  /** Borde izquierdo y ancho de la franja del grupo (área táctil y resaltado). */
  readonly x: number;
  readonly width: number;
  readonly center: number;
  /** Una barra por serie (altura 0 si el valor es ≤ 0). */
  readonly bars: readonly ColumnRect[];
}

export interface ColumnLayoutInput {
  /** Ancho y alto del área de trazado (sin ejes). */
  readonly plotX: number;
  readonly plotWidth: number;
  readonly plotTop: number;
  readonly plotHeight: number;
  /** values[g][s]: valor de la serie s en el grupo g. */
  readonly values: readonly (readonly number[])[];
  /** Valor de la marca superior del eje (escala 0..top). */
  readonly top: number;
  /** Ancho máximo de una barra (marcas finas). */
  readonly maxBarWidth?: number;
  /** Separación entre barras de un grupo (2 px de superficie). */
  readonly barGap?: number;
}

/** Columnas agrupadas ancladas a la línea base; los valores negativos se dibujan en 0. */
export function columnLayout(input: ColumnLayoutInput): readonly ColumnSlot[] {
  const n = input.values.length;
  if (n === 0 || input.plotWidth <= 0) return [];
  const slotWidth = input.plotWidth / n;
  const series = Math.max(1, ...input.values.map((v) => v.length));
  const gap = input.barGap ?? 2;
  const maxBar = input.maxBarWidth ?? 16;
  // Las barras ocupan como mucho el 70 % de la franja; el resto separa los grupos.
  const barWidth = Math.max(2, Math.min(maxBar, (slotWidth * 0.7 - gap * (series - 1)) / series));
  const groupWidth = barWidth * series + gap * (series - 1);
  const baseline = input.plotTop + input.plotHeight;
  const scale = (v: number): number =>
    input.top > 0 ? (Math.max(0, v) / input.top) * input.plotHeight : 0;
  return input.values.map((vals, g) => {
    const x = input.plotX + g * slotWidth;
    const center = x + slotWidth / 2;
    const start = center - groupWidth / 2;
    return {
      x,
      width: slotWidth,
      center,
      bars: vals.map((v, s) => {
        const h = scale(v);
        return { x: start + s * (barWidth + gap), y: baseline - h, width: barWidth, height: h };
      }),
    };
  });
}

/**
 * Trazado SVG de una barra con las esquinas superiores redondeadas y la base recta (anclada a la
 * línea base). Radio máximo 4 px, limitado por el ancho y la altura.
 */
export function roundedTopBarPath(r: ColumnRect, radius = 4): string {
  if (r.height <= 0 || r.width <= 0) return '';
  const rad = Math.min(radius, r.width / 2, r.height);
  const x0 = r.x;
  const x1 = r.x + r.width;
  const y0 = r.y;
  const y1 = r.y + r.height;
  const f = (n: number): string => String(Math.round(n * 100) / 100);
  return [
    `M${f(x0)},${f(y1)}`,
    `L${f(x0)},${f(y0 + rad)}`,
    `Q${f(x0)},${f(y0)} ${f(x0 + rad)},${f(y0)}`,
    `L${f(x1 - rad)},${f(y0)}`,
    `Q${f(x1)},${f(y0)} ${f(x1)},${f(y0 + rad)}`,
    `L${f(x1)},${f(y1)}`,
    'Z',
  ].join(' ');
}

/** "1.500,00" → "1.500" si la parte decimal es solo ceros (etiquetas del eje). */
export function trimZeroDecimals(text: string, decimal: string): string {
  const i = text.lastIndexOf(decimal);
  if (i < 0) return text;
  return /^0+$/.test(text.slice(i + decimal.length)) ? text.slice(0, i) : text;
}
