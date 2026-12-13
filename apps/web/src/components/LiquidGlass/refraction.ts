/** 圆角矩形弧面法线的位移贴图：中心不偏移，只有边缘参与折射。 */
export function createRefractionMap(width: number, height: number, radius: number) {
  const mapWidth = Math.max(2, Math.min(512, Math.ceil(width * 2)));
  const mapHeight = Math.max(2, Math.min(512, Math.ceil(height * 2)));
  const data = new Uint8ClampedArray(mapWidth * mapHeight * 4);
  const corner = Math.max(1, Math.min(radius, width / 2, height / 2));
  const bevel = Math.min(corner * 0.78, height * 0.34, width * 0.34, 44);

  for (let y = 0; y < mapHeight; y += 1) {
    for (let x = 0; x < mapWidth; x += 1) {
      const dx = ((x + 0.5) / mapWidth) * width - width / 2;
      const dy = ((y + 0.5) / mapHeight) * height - height / 2;
      const qx = Math.abs(dx) - (width / 2 - corner);
      const qy = Math.abs(dy) - (height / 2 - corner);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const length = Math.hypot(ox, oy);
      const distance = corner - length - Math.min(Math.max(qx, qy), 0);
      // 中心保持清晰。位移在弧面中段达到峰值，到轮廓处归零，避免采样越界产生镜像。
      const edge = Math.min(1, Math.max(0, 1 - distance / bevel));
      const strength = edge * edge * (3 - 2 * edge) * (1 - edge);
      const nx = length > 0 ? ox / length : Number(qx > qy);
      const ny = length > 0 ? oy / length : Number(qy >= qx);
      const offset = (y * mapWidth + x) * 4;

      data[offset] = 128 + Math.sign(dx) * nx * strength * 127;
      data[offset + 1] = 128 + Math.sign(dy) * ny * strength * 127;
      data[offset + 2] = 128;
      data[offset + 3] = 255;
    }
  }

  return { width: mapWidth, height: mapHeight, data, scale: bevel * 2 };
}
