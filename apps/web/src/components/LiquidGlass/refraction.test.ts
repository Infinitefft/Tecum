import { describe, expect, it } from 'vitest';

import { createRefractionMap } from './refraction';

describe('rounded glass refraction map', () => {
  it('keeps the center neutral and bends opposite edges in opposite directions', () => {
    const map = createRefractionMap(80, 40, 12);
    const pixel = (x: number, y: number) => [
      ...map.data.slice((y * map.width + x) * 4, (y * map.width + x) * 4 + 4),
    ];
    const center = pixel(80, 40);
    expect(center).toEqual([128, 128, 128, 255]);
    expect(pixel(1, 40)[0]).toBeLessThan(128);
    expect(pixel(158, 40)[0]).toBeGreaterThan(128);
    expect(pixel(80, 1)[1]).toBeLessThan(128);
    expect(pixel(80, 78)[1]).toBeGreaterThan(128);
    expect(pixel(1, 40)[0] + pixel(158, 40)[0]).toBeCloseTo(256, 0);
  });

  it('curves both axes at rounded corners without adding random distortion', () => {
    const first = createRefractionMap(28, 20, 9);
    const second = createRefractionMap(28, 20, 9);
    expect(first.data).toEqual(second.data);
    const offset = (9 * first.width + 9) * 4;
    expect(first.data[offset]).toBeLessThan(128);
    expect(first.data[offset + 1]).toBeLessThan(128);
  });

  it('spreads refraction over the shoulder without mirroring the outer edge', () => {
    const map = createRefractionMap(48, 32, 16);
    const red = (x: number, y: number) => map.data[(y * map.width + x) * 4];
    // 32px 高的滑块在距边缘 7px 处仍有牵拉，约 11px 后恢复透明。
    expect(red(14, 32)).toBeLessThan(128);
    expect(red(22, 32)).toBe(128);
    expect(red(8, 32)).toBeLessThan(red(0, 32));
    expect(red(8, 32)).toBeLessThan(red(14, 32));
    expect(red(0, 0)).toBe(128);
    expect(map.data[1]).toBe(128);
  });

  it('scales the bend with the curved rim and keeps a flat center', () => {
    const small = createRefractionMap(48, 32, 16);
    const large = createRefractionMap(96, 64, 32);
    expect(large.scale).toBeCloseTo(2 * small.scale);
    expect(createRefractionMap(96, 64, 8).scale).toBeLessThan(small.scale);
    const center = ((large.height / 2) * large.width + large.width / 2) * 4;
    expect([...large.data.slice(center, center + 2)]).toEqual([128, 128]);
  });

  it('bounds texture size for large surfaces', () => {
    const map = createRefractionMap(1000, 600, 20);
    expect(map.width).toBe(512);
    expect(map.height).toBe(512);
    expect(map.data.length).toBe(512 * 512 * 4);
  });
});
