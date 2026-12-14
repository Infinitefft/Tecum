import { describe, expect, it } from 'vitest';

import { getColumns, layoutSkyline } from './skyline';

describe('Masonry', () => {
  it.each([[320, 1], [480, 2], [720, 3], [960, 4], [1199.5, 4], [1200, 5], [1800, 5]])(
    'fits equal columns at width %d', (width, expected) => {
      const { count, columnWidth } = getColumns(width, 16, 5);
      expect(count).toBe(expected);
      expect(count * columnWidth + (count - 1) * 16).toBeCloseTo(width);
    },
  );

  it('fills the shortest column, breaking ties from the left', () => {
    const columns = getColumns(810, 10, 2);
    const items = [200, 100, 90, 60].map((height, i) => ({ id: String(i), height }));
    expect(layoutSkyline(items, columns, 10)).toEqual({
      positions: [
        { id: '0', x: 0, y: 0 }, { id: '1', x: 410, y: 0 },
        { id: '2', x: 410, y: 110 }, { id: '3', x: 0, y: 210 },
      ],
      height: 270,
    });
    expect(layoutSkyline([], columns, 10).height).toBe(0);
  });
});
