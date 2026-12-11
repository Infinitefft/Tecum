type Rectangle = { id: string; width: number; height: number };
type Segment = { x: number; y: number; width: number };

function findPosition(skyline: readonly Segment[], width: number, availableWidth: number) {
  let bestIndex = 0;
  let bestY = Infinity;
  for (let start = 0; start < skyline.length; start++) {
    if (skyline[start].x + width > availableWidth + 0.01) {
      continue;
    }
    let remaining = width;
    let y = 0;
    for (let index = start; index < skyline.length && remaining > 0; index++) {
      y = Math.max(y, skyline[index].y);
      remaining -= skyline[index].width;
    }
    if (y < bestY) {
      bestIndex = start;
      bestY = y;
    }
  }
  return { bestIndex, bestY };
}

/** 按输入顺序放置，不旋转图片；优先选择最低位置，同高度时靠左。 */
export function layoutSkyline(items: readonly Rectangle[], containerWidth: number, gap: number) {
  const positions: { id: string; x: number; y: number }[] = [];
  let height = 0;
  if (containerWidth <= 0) {
    return { positions, height };
  }
  // 右侧也预留一个 gap，确保最后一张图片能贴近容器右边缘。
  const skyline: Segment[] = [{ x: 0, y: 0, width: containerWidth + gap }];
  for (const item of items) {
    const width = item.width + gap;
    const { bestIndex, bestY } = findPosition(skyline, width, containerWidth + gap);
    const x = skyline[bestIndex].x;
    positions.push({ id: item.id, x, y: bestY });
    height = Math.max(height, bestY + item.height);

    // 新图片覆盖的区间抬高，其余轮廓保留。
    const right = x + width;
    skyline.splice(bestIndex, 0, { x, y: bestY + item.height + gap, width });
    let next = bestIndex + 1;
    while (next < skyline.length && skyline[next].x < right) {
      const segment = skyline[next];
      const overlap = right - segment.x;
      if (overlap >= segment.width) {
        skyline.splice(next, 1);
      } else {
        skyline[next] = { x: right, y: segment.y, width: segment.width - overlap };
        break;
      }
    }
    // 合并相邻的等高段，避免轮廓随图片数量不断碎片化。
    for (next = 1; next < skyline.length;) {
      if (skyline[next - 1].y === skyline[next].y) {
        skyline[next - 1].width += skyline[next].width;
        skyline.splice(next, 1);
      } else {
        next++;
      }
    }
  }
  return { positions, height };
}
