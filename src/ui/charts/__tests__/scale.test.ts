import { columnLayout, niceTicks, roundedTopBarPath, trimZeroDecimals } from '../scale';

describe('niceTicks', () => {
  it('marcas 1-2-5 desde 0 que cubren el máximo', () => {
    expect(niceTicks(80000)).toEqual([0, 20000, 40000, 60000, 80000]);
    expect(niceTicks(50000)).toEqual([0, 20000, 40000, 60000]);
    expect(niceTicks(12)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(1)).toEqual([0, 1]);
  });

  it('sin datos positivos: solo la línea base', () => {
    expect(niceTicks(0)).toEqual([0]);
    expect(niceTicks(-5)).toEqual([0]);
    expect(niceTicks(Number.NaN)).toEqual([0]);
  });

  it('la última marca nunca queda por debajo del máximo', () => {
    for (const max of [3, 7, 99, 101, 999, 123456, 999999999999]) {
      const t = niceTicks(max);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(max);
      expect(t.length).toBeLessThanOrEqual(7);
    }
  });
});

describe('columnLayout', () => {
  const base = { plotX: 40, plotWidth: 300, plotTop: 10, plotHeight: 100, top: 100 };

  it('franjas iguales, barras ancladas a la base y proporcionales', () => {
    const slots = columnLayout({
      ...base,
      values: [
        [100, 50],
        [0, 25],
        [-10, 0],
      ],
    });
    expect(slots.map((s) => s.x)).toEqual([40, 140, 240]);
    expect(slots.every((s) => s.width === 100)).toBe(true);
    const [a, b] = slots[0]?.bars ?? [];
    expect(a).toMatchObject({ y: 10, height: 100 });
    expect(b).toMatchObject({ y: 60, height: 50 });
    expect((a?.x ?? 0) + (a?.width ?? 0) + 2).toBeCloseTo(b?.x ?? 0);
    // Negativos y ceros: altura 0 sobre la base.
    expect(slots[2]?.bars.map((r) => r.height)).toEqual([0, 0]);
    expect(slots[2]?.bars[0]?.y).toBe(110);
  });

  it('las barras son finas (máx. 16) y caben en su franja', () => {
    const wide = columnLayout({ ...base, values: [[1, 1]] });
    expect(wide[0]?.bars[0]?.width).toBe(16);
    const narrow = columnLayout({ ...base, plotWidth: 120, values: Array(12).fill([1, 1]) });
    for (const s of narrow) {
      const first = s.bars[0];
      const last = s.bars[1];
      expect(first?.x ?? 0).toBeGreaterThanOrEqual(s.x);
      expect((last?.x ?? 0) + (last?.width ?? 0)).toBeLessThanOrEqual(s.x + s.width);
    }
  });

  it('sin grupos o sin ancho: vacío', () => {
    expect(columnLayout({ ...base, values: [] })).toEqual([]);
    expect(columnLayout({ ...base, plotWidth: 0, values: [[1]] })).toEqual([]);
  });
});

describe('roundedTopBarPath', () => {
  it('esquinas superiores redondeadas, base recta', () => {
    expect(roundedTopBarPath({ x: 0, y: 0, width: 10, height: 20 })).toBe(
      'M0,20 L0,4 Q0,0 4,0 L6,0 Q10,0 10,4 L10,20 Z',
    );
  });
  it('el radio se limita por la altura; sin altura no hay trazado', () => {
    expect(roundedTopBarPath({ x: 0, y: 18, width: 10, height: 2 })).toContain('Q0,18 2,18');
    expect(roundedTopBarPath({ x: 0, y: 0, width: 10, height: 0 })).toBe('');
  });
});

describe('trimZeroDecimals', () => {
  it('quita solo decimales en cero', () => {
    expect(trimZeroDecimals('1.500,00', ',')).toBe('1.500');
    expect(trimZeroDecimals('1.500,50', ',')).toBe('1.500,50');
    expect(trimZeroDecimals('1,500.00', '.')).toBe('1,500');
    expect(trimZeroDecimals('1.000', ',')).toBe('1.000');
  });
});
