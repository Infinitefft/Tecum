import { describe, expect, it } from 'vitest';

import { layoutSkyline } from './skyline';

describe('Skyline layout', () => {
  it('packs different widths left to right and reuses the lower skyline', () => {
    const result = layoutSkyline([
      { id: 'portrait', width: 100, height: 200 },
      { id: 'landscape', width: 200, height: 100 },
      { id: 'next', width: 200, height: 60 },
    ], 310, 10);
    expect(result).toEqual({
      positions: [{ id: 'portrait', x: 0, y: 0 }, { id: 'landscape', x: 110, y: 0 }, { id: 'next', x: 110, y: 110 }],
      height: 200,
    });
  });

  it('places a wide image above every skyline segment it spans', () => {
    const result = layoutSkyline([
      { id: 'a', width: 100, height: 100 },
      { id: 'b', width: 100, height: 200 },
      { id: 'wide', width: 210, height: 50 },
    ], 210, 10);
    expect(result.positions[2]).toEqual({ id: 'wide', x: 0, y: 210 });
    expect(result.height).toBe(260);
    expect(layoutSkyline([], 210, 10).height).toBe(0);
    expect(layoutSkyline([], 0, 10).positions).toEqual([]);
  });

  it('keeps mixed sizes inside the container without overlapping, including after resize', () => {
    for (const containerWidth of [320, 767.375, 1200]) {
      const items = Array.from({ length: 80 }, (_, index) => ({
        id: String(index), width: 60 + (index * 47) % 240, height: 80 + (index * 71) % 260,
      }));
      const { positions, height } = layoutSkyline(items, containerWidth, 16);
      positions.forEach((position, index) => {
        const item = items[index];
        expect(Number.isFinite(position.y)).toBe(true);
        expect(position.x).toBeGreaterThanOrEqual(0);
        expect(position.x + item.width).toBeLessThanOrEqual(containerWidth + 0.01);
        expect(position.y + item.height).toBeLessThanOrEqual(height);
        for (let previous = 0; previous < index; previous++) {
          const other = positions[previous];
          const otherSize = items[previous];
          const separated = position.x >= other.x + otherSize.width + 16 - 0.01 ||
            other.x >= position.x + item.width + 16 - 0.01 ||
            position.y >= other.y + otherSize.height + 16 - 0.01 ||
            other.y >= position.y + item.height + 16 - 0.01;
          expect(separated).toBe(true);
        }
      });
    }
  });
});
